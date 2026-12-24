import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guardFrames } from './frameGuard.js';
import { createLoader } from './loader.js';
import { FAULTS, startFault } from './startScreen.js';

/** Lataaja, jonka vaiheet kirjautuvat ja jonka rakentamisen tai kääntämisen voi kaataa. */
function setup() {
  const log = [];
  const broken = { build: false, compile: false };
  const step = (name) => () => {
    log.push(name);
    if (broken[name]) throw new Error(name);
  };
  const loader = createLoader({
    settle: async () => {}, build: step('build'), compile: async () => step('compile')(), onReady: step('ready'), onFail: ({ message }) => log.push(`fail ${message}`),
  });
  return { loader, log, broken };
}

test('ensimmäinen kenttä on jo rakennettu: siitä käännetään vain varjostimet', async () => {
  const { loader, log } = setup();
  assert.equal(loader.ready, false);
  await loader.refresh();
  assert.deepEqual([log, loader.ready], [['compile', 'ready'], true]);
});

test('vain viimeisin valittu kenttä valmistuu', async () => {
  const { loader, log } = setup();
  await Promise.all([loader.load(), loader.load(), loader.load()]);
  assert.deepEqual(log, ['build', 'compile', 'ready']);
});

test('kaatunut rakentaminen kerrotaan, ja uusi yritys onnistuu', async () => {
  const { loader, log, broken } = setup();
  broken.build = true;
  await loader.load();
  assert.deepEqual([log, loader.ready, loader.failed], [['build', 'fail build'], false, true]);
  broken.build = false;
  await loader.refresh(); // esimerkiksi näytönohjaimen palattua: kenttää ei ole, joten se rakennetaan
  assert.deepEqual([log.slice(2), loader.ready, loader.failed], [['build', 'compile', 'ready'], true, false]);
});

test('kaatunut varjostinten käännös kerrotaan', async () => {
  const { loader, log, broken } = setup();
  broken.compile = true;
  await loader.load();
  assert.deepEqual([log, loader.failed], [['build', 'compile', 'fail compile'], true]);
});

test('vanhentuneen kentän virhe ei häiritse uutta', async () => {
  const log = [];
  let fail;
  let first = true;
  const loader = createLoader({
    settle: async () => {}, build() {}, onReady: () => log.push('ready'), onFail: () => log.push('fail'),
    compile: () => (first ? new Promise((resolve, reject) => { first = false; fail = reject; }) : undefined),
  });
  const old = loader.load();
  await new Promise(setImmediate);
  const next = loader.load();
  fail(new Error('vanha'));
  await Promise.all([old, next]);
  assert.deepEqual([log, loader.ready], [['ready'], true]);
});

test('yksittäinen virhe kuvassa ohitetaan, jatkuva pysäyttää pelin kerran', () => {
  const log = [];
  let broken = true;
  let frames = 0;
  const frame = guardFrames(() => {
    frames += 1;
    if (broken) throw new Error('kuva');
  }, () => log.push('crash'), () => log.push('report'));
  for (let i = 0; i < 29; i++) frame(i);
  broken = false;
  frame(29);
  assert.deepEqual(log, ['report']);
  broken = true;
  for (let i = 0; i < 100; i++) frame(i);
  assert.deepEqual([log, frames], [['report', 'report', 'crash'], 60]);
});

test('käynnistyksen virhe erottaa puuttuvan grafiikan verkkovirheestä', () => {
  assert.equal(startFault(() => true), 'start');
  assert.equal(startFault(() => false), 'webgl');
  assert.equal(startFault(() => { throw new Error('estetty'); }), 'webgl');
  for (const { title, text } of Object.values(FAULTS)) assert.ok(title && text.endsWith('.'));
});
