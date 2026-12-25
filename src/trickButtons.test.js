import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_KEYS } from './keyBindings.js';
import { RIDES, rideOf } from './rides.js';
import { trickButtons } from './trickButtons.js';

const { tricks } = rideOf('surffi');

test('surffissa näkyvät hypyn, voltin, pyörähdyksen ja otteiden napit pelaajan omilla näppäimillä', () => {
  const caps = (keys, pad) => trickButtons(tricks, keys, pad).map((button) => button.caps.join(' '));
  assert.deepEqual(caps(DEFAULT_KEYS, false), ['D', 'E', 'A D', 'Väli', 'S']);
  assert.deepEqual(caps({ ...DEFAULT_KEYS, flip: [null, 'KeyQ'] }, false)[1], 'Q');
  assert.deepEqual(caps(DEFAULT_KEYS, true), ['Tatti oikealle', '□', 'Tatti', '✕', 'L2']);
  assert.deepEqual(RIDES.filter((ride) => ride.tricks).map(({ id }) => id), ['surffi'], 'muilla kentillä ruudulla on vain laskuri');
});

test('nappi syttyy samasta syötteestä, joka tekee tempun', () => {
  const idle = { steer: 0, flip: 0, handbrake: 0, brake: 0 };
  const lit = (input) => trickButtons(tricks, DEFAULT_KEYS, false).filter(({ pressed }) => pressed({ ...idle, ...input })).map(({ label }) => label);
  assert.deepEqual(lit({}), []);
  assert.deepEqual(lit({ flip: 1 }), ['Takavoltti']);
  assert.deepEqual(lit({ handbrake: 1 }), ['Indy-ote']);
  assert.deepEqual(lit({ brake: 1 }), ['Method-ote']);
  assert.deepEqual(lit({ steer: -1 }), ['Harjalle ja ilmaan', 'Pyörähdys']);
  assert.deepEqual(lit({ steer: 1 }), ['Pyörähdys']);
});
