import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARS } from './cars.js';
import { EngineVoice } from './engineVoice.js';
import { ENGINE_IDS, engineOf } from './engines.js';

const RATE = 48000;
const BLOCK = 128;

/** Soittaa moottoria ja palauttaa äänen. at(t) antaa kierrokset, kaasun ja rajoittimen katkon. */
function play(id, seconds, at) {
  const voice = new EngineVoice(RATE, engineOf(id).voice, 5);
  const out = new Float32Array(Math.floor((seconds * RATE) / BLOCK) * BLOCK);
  for (let n = 0; n < out.length; n += BLOCK) voice.render(out.subarray(n, n + BLOCK), ...at(n / RATE));
  return out;
}
const steady = (id, rpm, load) => play(id, 0.9, () => [rpm, load]).subarray(RATE * 0.5);

/** Äänen voimakkuus taajuudella (Hz). */
function levelAt(data, frequency) {
  let re = 0;
  let im = 0;
  for (let n = 0; n < data.length; n++) {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / data.length);
    re += data[n] * window * Math.cos((2 * Math.PI * frequency * n) / RATE);
    im += data[n] * window * Math.sin((2 * Math.PI * frequency * n) / RATE);
  }
  return Math.hypot(re, im) / data.length;
}

/** Voimakkuus desibeleinä; matalat äänet painavat vähemmän kuten korvassa. */
function loudness(data) {
  let last = 0;
  let high = 0;
  let sum = 0;
  for (const sample of data) {
    high = 0.98 * (high + sample - last);
    last = sample;
    sum += high ** 2;
  }
  return 10 * Math.log10(sum / data.length);
}

test('jokaisella pelin autolla on oma moottori, tuntematon saa oletuksen', () => {
  for (const { id } of CARS) assert.ok(ENGINE_IDS.includes(id), id);
  assert.ok(ENGINE_IDS.includes('bmw'));
  for (const id of ['tuntematon', 'constructor', undefined]) assert.equal(engineOf(id), engineOf('viima'));
});

test('sytytyksiä on oikea määrä kierrosta kohti', () => {
  // Kuutosella kolme sytytystä kierroksella, nelosella ja kaksiroottorisella kaksi.
  for (const [id, order] of [['viima', 3], ['supra', 3], ['varjo', 2], ['bmw', 2]]) {
    const rpm = 4800;
    const sound = steady(id, rpm, 1);
    const firing = levelAt(sound, (order * rpm) / 60);
    const wrong = levelAt(sound, ((order === 3 ? 2 : 3) * rpm) / 60);
    assert.ok(firing > 2.5 * wrong, `${id}: ${(firing / wrong).toFixed(1)}`);
  }
});

test('voimakkuus on kaikilla autoilla sama', () => {
  for (const [place, load] of [[0.4, 1], [0.7, 1], [0.95, 1], [0.7, 0]]) {
    const levels = ENGINE_IDS.map((id) => loudness(steady(id, engineOf(id).limit * place, load)));
    assert.ok(Math.max(...levels) - Math.min(...levels) < 3, levels.map((level) => level.toFixed(1)).join(' '));
  }
});

test('ääni ei leikkaudu eikä naksu kaasun, vaihdon, rajoittimen ja noston aikana', () => {
  for (const id of ENGINE_IDS) {
    const { idle, limit } = engineOf(id);
    const sound = play(id, 6, (t) => {
      if (t < 1) return [idle, 0, 0];
      if (t < 3) return [idle + ((limit - idle) * (t - 1)) / 2, 1, 0];
      if (t < 3.2) return [limit * 0.7, 0.1, 0];
      if (t < 4) return [limit, 1, Math.floor(t * 14) % 2];
      return [limit * (1 - (t - 4) / 3), 0, 0];
    });
    let step = 0;
    for (let n = 1; n < sound.length; n++) step = Math.max(step, Math.abs(sound[n] - sound[n - 1]));
    const peak = sound.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
    assert.ok(peak < 1, `${id}: ${peak}`);
    assert.ok(step < 0.6, `${id}: ${step}`);
    const offset = Math.abs(sound.reduce((sum, sample) => sum + sample) / sound.length);
    assert.ok(offset < 0.01, `${id}: ${offset}`);
  }
});
