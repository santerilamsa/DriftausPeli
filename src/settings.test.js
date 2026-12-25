import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_KEYS } from './keyBindings.js';
import { AUTO, QUALITY } from './quality.js';
import { createResolutionControl } from './resolution.js';
import { cleanSettings, createSettings } from './settings.js';
import { fakeStorage } from './testStorage.js';

const KEY = 'driftauspeli.asetukset';
const DEFAULTS = { graphics: AUTO, volume: 1, engine: 1, effects: 1, rivals: true, rumble: true, deadZone: 0.1, keys: DEFAULT_KEYS };

test('ilman tallennusta käytetään oletuksia, ja muutokset muistetaan', () => {
  const storage = fakeStorage();
  const settings = createSettings(() => storage);
  assert.deepEqual(settings.get(), DEFAULTS);
  const keys = { ...DEFAULT_KEYS, handbrake: ['KeyX', null] };
  settings.set({ graphics: 'kevyt', engine: 0.4 });
  settings.set({ rumble: false, keys });
  assert.deepEqual(createSettings(() => storage).get(), { ...DEFAULTS, graphics: 'kevyt', engine: 0.4, rumble: false, keys });
});

test('viallinen tallennus ei kaada peliä', () => {
  for (const text of ['', '{', 'null', '7', '"kevyt"', '[]', '{"keys":5,"volume":"kova"}']) {
    const storage = fakeStorage();
    storage.setItem(KEY, text);
    assert.deepEqual(createSettings(() => storage).get(), DEFAULTS, text);
  }
});

test('viallinen kohta ei vie muita asetuksia mukanaan', () => {
  const settings = cleanSettings({ graphics: 'toString', volume: 5, engine: -1, effects: null, deadZone: 9, rumble: false, turha: 1 });
  assert.deepEqual(settings, { ...DEFAULTS, volume: 1, engine: 0, rumble: false, deadZone: 0.3 });
});

test('estetty tallennustila: asetukset toimivat sivun sulkemiseen asti', () => {
  const blocked = createSettings(() => { throw new Error('estetty'); });
  blocked.set({ volume: 0.5 });
  assert.equal(blocked.get().volume, 0.5);
  const full = createSettings(() => ({ getItem: () => null, setItem() { throw new Error('täynnä'); } }));
  full.set({ graphics: 'tarkka' });
  assert.equal(full.get().graphics, 'tarkka');
});

test('grafiikkatasot: automaattinen toimii kuten ennen, muut pysyvät rajoissaan', () => {
  assert.equal(QUALITY[AUTO].limits(1.25), null);
  /** Pienin ja suurin tarkkuus, kun kone on ensin hidas ja sitten nopea. */
  const range = (id, display) => {
    const used = [];
    const control = createResolutionControl(display, (scale) => used.push(scale), QUALITY[id].limits(display));
    for (let i = 0; i < 2000; i++) control(1 / 20);
    for (let i = 0; i < 20000; i++) control(1 / 60);
    return [Math.min(...used), Math.max(...used)];
  };
  assert.deepEqual(range('kevyt', 1.25), [0.5, 0.65]);
  for (const display of [1, 1.25, 2]) assert.deepEqual(range('normaali', display), [1, 1]);
  assert.deepEqual(range('tarkka', 1), [1.5, 1.5]);
  assert.deepEqual(range('tarkka', 3), [2, 2]);
});
