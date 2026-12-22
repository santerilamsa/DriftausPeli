import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createControls } from './controls.js';
import { isTyping } from './typing.js';

const input = (type) => ({ tagName: 'INPUT', type });

test('tekstikentät tunnistetaan, valinnat ja painikkeet eivät ole niitä', () => {
  for (const type of ['text', 'email', 'password']) assert.equal(isTyping({ target: input(type) }), true);
  for (const target of [input('radio'), { tagName: 'BUTTON', type: 'submit' }, {}, null]) assert.equal(isTyping({ target }), false);
});

test('kirjoittaminen ei laukaise pelin näppäimiä', () => {
  const listeners = {};
  globalThis.window = { addEventListener: (type, listener) => { listeners[type] = listener; } };
  const calls = [];
  const pad = { blockHandbrake() {}, stopRumble() {} };
  const controls = createControls({
    onReset: () => calls.push('reset'), onMute: () => calls.push('mute'), onPause: () => calls.push('pause'),
  }, pad);
  let prevented = 0;
  const press = (code, target) => listeners.keydown({ code, target, preventDefault: () => { prevented += 1; } });
  const codes = ['KeyM', 'KeyR', 'Escape', 'Space', 'ArrowUp', 'ArrowLeft', 'KeyW'];
  for (const enabled of [false, true]) {
    controls.setEnabled(enabled);
    for (const type of ['email', 'password']) for (const code of codes) press(code, input(type));
  }
  assert.deepEqual(calls, []);
  assert.equal(prevented, 0);
  for (const code of codes) press(code, {});
  assert.deepEqual(calls, ['mute', 'reset', 'pause']);
  assert.equal(prevented, 4);
  delete globalThis.window;
});
