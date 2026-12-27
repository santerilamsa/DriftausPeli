import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createControls } from './controls.js';
import { createTurnWatch, goLandscape, isHandheld } from './landscape.js';
import { AUTO, QUALITY, qualityOf } from './quality.js';
import { RIDES, hintOf, rideOf } from './rides.js';
import { buttonsAt, createTouchInput } from './touchInput.js';
import { createVehicle } from './vehicle.js';

// Puhelin 844 × 390: kaasu oikeassa alakulmassa, jarru sen vasemmalla puolella ja käsijarru yläpuolella
const BUTTONS = [
  { input: 'throttle', x: 780, y: 330, radius: 40 },
  { input: 'brake', x: 692, y: 330, radius: 40 },
  { input: 'handbrake', x: 780, y: 242, radius: 40 },
  { input: 'flip', x: 692, y: 242, radius: 40 },
];
function phone() {
  const touch = createTouchInput();
  touch.setLayout({ width: 844, height: 390, buttons: BUTTONS });
  return touch;
}

test('sormi painaa lähintä painiketta ja kahden välissä molempia', () => {
  for (const { input, x, y } of BUTTONS) assert.deepEqual(buttonsAt(x, y, BUTTONS), [input]);
  assert.deepEqual(buttonsAt(780, 286, BUTTONS).sort(), ['handbrake', 'throttle']);
  assert.deepEqual(buttonsAt(736, 330, BUTTONS).sort(), ['brake', 'throttle']);
  assert.deepEqual(buttonsAt(840, 385, BUTTONS), ['throttle'], 'reunan yli liukunut sormi ei päästä kaasua');
  assert.deepEqual(buttonsAt(10, 10, []), []);
});

test('ohjaus alkaa sormen kohdalta ja on portaaton, vasen on positiivinen', () => {
  const touch = phone();
  touch.down(1, 150, 300);
  assert.equal(touch.read().steer, 0);
  assert.equal(touch.read().steering, true);
  touch.move(1, 130, 300);
  const slight = touch.read().steer;
  assert.ok(slight > 0.05 && slight < 0.6, `${slight}`);
  touch.move(1, 20, 300);
  assert.equal(touch.read().steer, 1);
  touch.move(1, 220, 300);
  assert.equal(touch.read().steer, -1);
});

test('pitkälle liukunut sormi pääsee vastaohjaukseen heti', () => {
  const touch = phone();
  touch.down(1, 300, 300);
  touch.move(1, 100, 300);
  const { reach } = touch.thumb();
  touch.move(1, 100 + reach, 300);
  assert.equal(touch.read().steer, 0);
  touch.move(1, 100 + 2 * reach, 300);
  assert.equal(touch.read().steer, -1);
});

test('peukalot toimivat yhtä aikaa, ja nostettu sormi lopettaa vain oman syötteensä', () => {
  const touch = phone();
  touch.down(1, 100, 300);
  touch.down(2, 780, 330);
  touch.down(3, 692, 242);
  touch.move(1, 60, 300);
  assert.ok(touch.read().steer > 0);
  assert.equal(touch.read().throttle, 1);
  assert.equal(touch.read().flip, 1);
  touch.down(4, 50, 100); // toinen sormi vasemmalla ei sotke ohjausta
  touch.up(4);
  touch.up(2);
  assert.ok(touch.read().steer > 0);
  assert.equal(touch.read().throttle, 0);
  touch.move(2, 780, 330);
  assert.equal(touch.read().throttle, 0, 'nostettu sormi ei paina');
  touch.clear();
  assert.deepEqual(touch.read(), { throttle: 0, brake: 0, steer: 0, handbrake: 0, flip: 0, steering: false });
});

test('painallus säilyy, kun ruudun koko muuttuu ajon alussa', () => {
  const touch = phone();
  touch.down(1, 780, 330);
  touch.down(2, 100, 300);
  touch.move(2, 40, 300);
  touch.setLayout({ width: 844, height: 370, buttons: BUTTONS });
  assert.equal(touch.read().throttle, 1);
  assert.ok(touch.read().steer > 0.5);
});

const pad = { blockHandbrake() {}, stopRumble() {}, read: () => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, flip: 0 }) };

test('kosketus ohjaa ajoa, ja pyörät suoristuvat pehmeästi sormen noustessa', () => {
  globalThis.window = new EventTarget();
  const touch = phone();
  const controls = createControls({}, pad, touch, true);
  const car = createVehicle();
  controls.setEnabled(true);
  touch.down(1, 200, 300);
  touch.move(1, 100, 300);
  touch.down(2, 780, 286);
  assert.deepEqual(controls.read(car, 1 / 60), { throttle: 1, brake: 0, steer: 1, handbrake: 1, flip: 0 });
  touch.up(1);
  const after = controls.read(car, 1 / 60).steer;
  assert.ok(after > 0.3 && after < 1);
  for (let i = 0; i < 60; i++) controls.read(car, 1 / 60);
  assert.ok(Math.abs(controls.read(car, 1 / 60).steer) < 0.01);
  controls.setEnabled(false);
  assert.equal(touch.read().throttle, 0, 'tauko irrottaa sormet');
  delete globalThis.window;
});

test('ohjaustapa vaihtuu viimeksi käytetyn mukaan, mutta ruutunäppäimistö ei vie kosketusta', () => {
  globalThis.window = new EventTarget();
  const send = (type, fields) => {
    const event = new Event(type, { cancelable: true });
    for (const [name, value] of Object.entries(fields)) Object.defineProperty(event, name, { value });
    window.dispatchEvent(event);
  };
  const controls = createControls({ onMute() {} }, pad);
  assert.equal(controls.usingTouch(), false);
  send('pointerdown', { pointerType: 'mouse' });
  assert.equal(controls.usingTouch(), false);
  send('pointerdown', { pointerType: 'touch' });
  assert.equal(controls.usingTouch(), true);
  send('keydown', { code: 'KeyA', target: { tagName: 'INPUT', type: 'text' } });
  assert.equal(controls.usingTouch(), true);
  send('keydown', { code: 'KeyA' });
  assert.equal(controls.usingTouch(), false);
  assert.equal(createControls({}, pad, undefined, true).usingTouch(), true);
  delete globalThis.window;
});

test('jokaisella ajoneuvolla on kaasu, ja ohjeessa mainitut painikkeet ovat ruudulla', () => {
  for (const { id, touch = [] } of RIDES) {
    const inputs = touch.map(([input]) => input);
    assert.ok(!touch.length || inputs.includes('throttle'), id);
    assert.equal(new Set(inputs).size, inputs.length, id);
  }
  for (const id of ['kelkka', 'surffi']) {
    const ride = rideOf(id);
    assert.ok(ride.touch.some(([input, name]) => input === 'flip' && name === 'Voltti'));
    assert.match(hintOf(ride, 'E'), /E tai ohjaimen □/);
    assert.match(hintOf(ride, 'E', true), /Voltti-painike/);
    assert.doesNotMatch(hintOf(ride, 'E', true) + hintOf(ride, 'E'), /[{}]/);
  }
  assert.doesNotMatch(hintOf(rideOf('surffi'), 'E', true), /jarru|ohjaimen/);
});

test('pystyssä oleva puhelin pysäyttää ajon, ja kääntö jatkaa sitä', () => {
  let upright = false;
  const watch = createTurnWatch(() => upright);
  assert.equal(watch('driving'), null);
  upright = true;
  assert.equal(watch('menu'), null, 'valikkoa voi käyttää pystyssä');
  assert.equal(watch('driving'), 'pause');
  assert.equal(watch('paused'), null);
  upright = false;
  assert.equal(watch('paused'), 'resume');
  assert.equal(watch('paused'), null, 'pelaajan oma tauko ei jatku itsestään');
  upright = true;
  watch('driving');
  assert.equal(watch('menu'), null);
  upright = false;
  assert.equal(watch('paused'), null, 'valikossa käynti unohtaa pysäytyksen');
});

test('koko näyttö ja vaaka-asento eivät kaada peliä, vaikka selain estäisi ne', async () => {
  const calls = [];
  const page = { documentElement: { requestFullscreen: async () => calls.push('koko') } };
  await goLandscape(page, { orientation: { lock: async (way) => calls.push(way) } });
  assert.deepEqual(calls, ['koko', 'landscape']);
  await goLandscape({ documentElement: {} }, {}); // iPhone
  await goLandscape({ documentElement: { requestFullscreen: () => Promise.reject(new Error('estetty')) } }, {});
});

test('puhelimella automaattinen grafiikka on kevyempi, tietokoneella ennallaan', () => {
  assert.equal(isHandheld(() => ({ matches: true })), true);
  assert.equal(isHandheld(undefined), false);
  assert.equal(qualityOf(AUTO, false), QUALITY[AUTO]);
  const light = qualityOf(AUTO, true);
  assert.equal(light.blur, false);
  assert.ok(light.detail < 1);
  assert.equal(light.limits(3), null);
  assert.equal(qualityOf('tarkka', true).blur, true, 'pelaajan oma valinta pysyy');
});
