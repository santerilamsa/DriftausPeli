import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createControls } from './controls.js';
import { DEFAULT_KEYS, KEY_ACTIONS, assignKey, cleanKeys, keyName } from './keyBindings.js';
import { createVehicle } from './vehicle.js';

const isWhole = (keys) => {
  const codes = Object.values(keys).flat().filter(Boolean);
  assert.equal(new Set(codes).size, codes.length, 'sama näppäin kahdesti');
  for (const [action] of KEY_ACTIONS) assert.ok(keys[action].some(Boolean), `${action} ilman näppäintä`);
};

test('vapaa näppäin vaihtuu suoraan', () => {
  const { keys, done, message } = assignKey(DEFAULT_KEYS, 'handbrake', 0, 'KeyX');
  assert.deepEqual([keys.handbrake, done, message], [['KeyX', null], true, '']);
  assert.deepEqual(DEFAULT_KEYS.handbrake, ['Space', null]);
});

test('varattu näppäin vaihtaa paikkaa vanhan kanssa', () => {
  const { keys, message } = assignKey(DEFAULT_KEYS, 'throttle', 0, 'KeyS');
  assert.deepEqual([keys.throttle, keys.brake], [['KeyS', 'ArrowUp'], ['KeyW', 'ArrowDown']]);
  assert.equal(message, 'Jarru sai näppäimen W.');
});

test('toiminnolta ei voi viedä sen ainoaa näppäintä, mutta toisen kahdesta voi', () => {
  const refused = assignKey(DEFAULT_KEYS, 'mute', 1, 'Space');
  assert.equal(refused.done, false);
  assert.match(refused.message, /Käsijarru/);
  assert.deepEqual(refused.keys, DEFAULT_KEYS);
  const { keys, done } = assignKey(DEFAULT_KEYS, 'mute', 1, 'ArrowUp');
  assert.deepEqual([done, keys.mute, keys.throttle], [true, ['KeyM', 'ArrowUp'], ['KeyW', null]]);
});

test('selaimen omia näppäimiä ei voi valita', () => {
  for (const code of ['Escape', 'Tab', 'F5', 'ControlLeft', 'MetaLeft', 'AltRight', '', undefined, 'constructor']) {
    assert.equal(assignKey(DEFAULT_KEYS, 'mute', 0, code).done, false, code);
  }
});

test('satunnaiset vaihdot eivät koskaan jätä toimintoa ilman näppäintä tai samaa näppäintä kahdesti', () => {
  const codes = [...Object.values(DEFAULT_KEYS).flat().filter(Boolean), 'KeyX', 'Digit1', 'Numpad4'];
  let keys = DEFAULT_KEYS;
  for (let i = 0; i < 3000; i++) {
    const [action] = KEY_ACTIONS[(i * 7919) % KEY_ACTIONS.length];
    keys = assignKey(keys, action, (i * 31) % 2, codes[(i * i + 3 * i) % codes.length]).keys;
    isWhole(keys);
    assert.deepEqual(cleanKeys(keys), keys);
  }
});

test('tallennetuista näppäimistä hylätään ristiriidat ja puutteet', () => {
  const bad = [
    null, {}, { ...DEFAULT_KEYS, mute: [null, null] }, { ...DEFAULT_KEYS, mute: ['KeyW', null] },
    { ...DEFAULT_KEYS, mute: ['KeyX', 'KeyX'] }, { ...DEFAULT_KEYS, mute: ['Escape', null] }, { ...DEFAULT_KEYS, mute: 'KeyM' },
  ];
  for (const saved of bad) assert.deepEqual(cleanKeys(saved), DEFAULT_KEYS);
});

test('näppäinten nimet', () => {
  assert.deepEqual(['KeyW', 'Digit4', 'Numpad8', 'Semicolon', 'Space'].map(keyName), ['W', '4', 'Num 8', 'Ö', 'Väli']);
});

test('vaihdettu näppäin ohjaa autoa, eikä vanha enää tee mitään', () => {
  globalThis.window = new EventTarget();
  const calls = [];
  const pad = { blockHandbrake() {}, stopRumble() {}, configure: (options) => calls.push(options), read: () => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0 }) };
  const controls = createControls({ onReset: () => calls.push('reset'), onMute: () => calls.push('mute') }, pad);
  let { keys } = assignKey(DEFAULT_KEYS, 'throttle', 0, 'KeyI');
  ({ keys } = assignKey(keys, 'reset', 0, 'KeyT'));
  controls.configure({ keys, rumble: false, deadZone: 0.2 });
  controls.setEnabled(true);
  const press = (type, code) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));
  const throttle = () => controls.read(createVehicle(), 1 / 60).throttle;
  press('keydown', 'KeyW');
  assert.equal(throttle(), 0);
  press('keydown', 'KeyI');
  assert.equal(throttle(), 1);
  press('keydown', 'KeyR');
  press('keydown', 'KeyT');
  assert.deepEqual(calls, [{ rumble: false, dead: 0.2 }, 'reset']);
  delete globalThis.window;
});

test('ennen volttia tallennetut omat näppäimet säilyvät, ja voltti saa vapaan näppäimen', () => {
  const { flip, ...old } = assignKey(DEFAULT_KEYS, 'handbrake', 0, 'KeyX').keys;
  assert.deepEqual(cleanKeys(old), { ...old, flip: ['KeyE', null] });
  const busy = { ...old, handbrake: ['KeyE', 'KeyQ'] };
  assert.deepEqual(cleanKeys(busy), { ...busy, flip: ['KeyF', null] });
});
