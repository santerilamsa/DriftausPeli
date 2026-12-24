import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { OFF, ON, createGhost, createGhostChoice, ghostOpacity } from './ghost.js';
import { createGhostStore, trackId } from './ghostStore.js';
import { LEVELS } from './levels.js';
import { encodeRecording } from './recording.js';
import { recordLap } from './testDriver.js';
import { fakeStorage } from './testStorage.js';
import { trackOf } from './track.js';

const level = LEVELS.find(({ id }) => id === 'parkkitalo');
const lap = recordLap(level);
const track = trackId(lap.track);
const run = (car = 'viima') => ({ ...lap.recording, car, track });

/** IndexedDB:n korvike. */
function fakeBox() {
  const entries = new Map();
  return {
    entries,
    all: async (id) => [...entries.values()].filter((entry) => entry.level === id),
    async replace(entry, oldKeys) {
      for (const key of oldKeys) entries.delete(key);
      entries.set(entry.key, entry);
    },
  };
}
const brokenBox = () => ({
  all: async () => { throw new Error('estetty'); },
  replace: async () => { throw new Error('täynnä'); },
});

test('paras ajo korvaa vanhan, ja huonompi ei', async () => {
  const box = fakeBox();
  const store = createGhostStore(box);
  assert.equal(await store.save(run('viima'), 1000, 0), true);
  assert.equal(await store.save(run('supra'), 900, 1000), false);
  assert.equal(await store.save(run('supra'), 1000, 1000), false);
  assert.deepEqual(await store.load(level.id, track, 1000), run('viima'));
  assert.equal(await store.save(run('bmw'), 2000, 1000), true);
  assert.deepEqual(await store.load(level.id, track, 2000), run('bmw'));
  assert.equal(box.entries.size, 1);
});

test('haamu on vain sillä pelaajalla, jonka ennätys ajo on', async () => {
  const store = createGhostStore(fakeBox());
  await store.save(run('viima'), 1000, 0);
  await store.save(run('bmw'), 500, 0); // toinen pelaaja samalla koneella
  assert.equal((await store.load(level.id, track, 1000)).car, 'viima');
  assert.equal((await store.load(level.id, track, 500)).car, 'bmw');
  assert.equal(await store.load(level.id, track, 3000), null); // toisella laitteella ajettu ennätys
  assert.equal(await store.load(level.id, track, 0), null);
  assert.equal(await store.load('metsatie', track, 1000), null);
});

test('tallenteita kertyy kenttään enintään neljä', async () => {
  const box = fakeBox();
  const store = createGhostStore(box);
  for (let score = 1; score <= 8; score++) await store.save(run(), score, 0);
  assert.equal(box.entries.size, 4);
  assert.ok(await store.load(level.id, track, 8));
});

test('radan tunniste muuttuu, kun rata muuttuu', () => {
  assert.equal(trackId(trackOf(level)), track);
  const moved = { samples: lap.track.samples.map(({ position }, i) => ({ position: { x: position.x, y: position.y + (i === 40 ? 0.05 : 0), z: position.z } })) };
  assert.notEqual(trackId(moved), track);
  const ids = LEVELS.map((other) => trackId(trackOf(other)));
  assert.equal(new Set(ids).size, LEVELS.length);
});

test('muuttuneen radan, rikkinäinen tai vieras tallenne hylätään', async () => {
  const box = fakeBox();
  const store = createGhostStore(box);
  await store.save(run(), 1000, 0);
  assert.equal(await store.load(level.id, 'toinen', 1000), null);
  const [entry] = box.entries.values();
  const { bytes } = entry;
  for (const broken of [bytes.subarray(0, 500), new Uint8Array(300), undefined, 'teksti']) {
    entry.bytes = broken;
    assert.equal(await store.load(level.id, track, 1000), null);
  }
  entry.bytes = encodeRecording(run('poistettu'));
  assert.equal(await store.load(level.id, track, 1000), null);
  entry.bytes = bytes;
  assert.ok(await store.load(level.id, track, 1000));
});

test('tallennuksen virhe ei kaada peliä', async () => {
  for (const store of [createGhostStore(brokenBox()), createGhostStore()]) { // Nodessa ei ole IndexedDB:tä
    assert.equal(await store.save(run(), 1000, 0), false);
    assert.equal(await store.load(level.id, track, 1000), null);
  }
  assert.equal(await createGhostStore(fakeBox()).save(null, 1000, 0), false);
});

/** Automallit ilman tiedostoja: kori ja pyörät. */
function fakeModels() {
  const shown = [];
  const model = new THREE.Group();
  const material = Object.assign(new THREE.MeshStandardMaterial(), { name: 'paint' });
  for (const name of ['Body', 'WheelFL', 'WheelFR', 'WheelRL', 'WheelRR', 'CaliperFL', 'CaliperFR']) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(), material);
    part.name = name;
    model.add(part);
  }
  return {
    shown,
    prepare() {},
    async get(id) {
      shown.push(id);
      return model;
    },
  };
}
const isShown = (ghost) => ghost.object.children[0].visible;
const start = { x: lap.recording.places[0], y: lap.recording.places[1], z: lap.recording.places[2] };
const eye = { x: start.x, y: start.y + 2, z: start.z };

test('haamu lähtee pelaajan kanssa, häipyy maalissa ja alkaa alusta uudessa ajossa', async () => {
  const store = createGhostStore(fakeBox());
  await store.save(run('supra'), 1000, 0);
  const ghost = createGhost(fakeModels(), store);
  await ghost.load(level.id, track, 1000);
  ghost.update(start, eye, 5);
  assert.equal(isShown(ghost), false, 'ajo ei ole alkanut');
  for (let i = 0; i < 2; i++) {
    ghost.begin();
    ghost.update(start, eye, 0.1);
    assert.equal(isShown(ghost), false, 'lähdössä autot ovat päällekkäin');
    ghost.update(start, eye, 6);
    assert.equal(isShown(ghost), true);
    ghost.update(start, eye, 300);
    assert.equal(isShown(ghost), false, 'haamu on maalissa');
  }
  ghost.begin();
  ghost.update(start, eye, 6);
  ghost.stop();
  ghost.update(start, eye, 0.1);
  assert.equal(isShown(ghost), false);
});

test('uusi ennätys on haamuna heti, vaikka tallennus ei onnistu', async () => {
  const models = fakeModels();
  const ghost = createGhost(models, createGhostStore(brokenBox()));
  await ghost.load(level.id, track, 0);
  await ghost.record(run('bmw'), 2000, 1000);
  assert.deepEqual(models.shown, ['bmw']);
  ghost.begin();
  ghost.update(start, eye, 6);
  assert.equal(isShown(ghost), true);
  await ghost.record(run('supra'), 1500, 2000);
  assert.deepEqual(models.shown, ['bmw'], 'huonompi ajo ei vaihda haamua');
});

test('vain viimeksi pyydetty haamu tulee käyttöön', async () => {
  const waiting = [];
  const store = { load: () => new Promise((resolve) => { waiting.push(resolve); }) };
  const ghost = createGhost(fakeModels(), store);
  const first = ghost.load('eka', track, 1);
  const second = ghost.load('toka', track, 0);
  waiting[1](null);
  waiting[0](run());
  await Promise.all([first, second]);
  ghost.begin();
  ghost.update(start, eye, 6);
  assert.equal(isShown(ghost), false);
});

test('haamu väistyy auton ja kameran edestä', () => {
  const vehicle = { x: 0, y: 0, z: 0 };
  const camera = { x: 0, y: 2, z: 6 };
  const at = (x, z, left = 10) => ghostOpacity({ x, y: 0, z }, vehicle, camera, left);
  assert.equal(at(0, 0), 0);
  assert.equal(at(1, 4), 0); // auton ja kameran välissä
  assert.ok(at(0, -5) > 0 && at(0, -5) < at(0, -12));
  assert.equal(at(0, -20), at(12, 0));
  assert.equal(at(0, -300), 0);
  assert.equal(at(0, -20, 0), 0);
});

test('kesken ajon pois kytketty haamu katoaa heti ja palaa oikeaan kohtaan', async () => {
  const store = createGhostStore(fakeBox());
  await store.save(run('supra'), 1000, 0);
  const place = async (switches) => {
    const ghost = createGhost(fakeModels(), store);
    await ghost.load(level.id, track, 1000);
    ghost.begin();
    ghost.update(start, eye, 4);
    if (switches) {
      ghost.setOn(false);
      assert.equal(isShown(ghost), false);
    }
    ghost.update(start, eye, 3);
    assert.equal(isShown(ghost), !switches);
    ghost.setOn(true);
    ghost.update(start, eye, 1);
    assert.equal(isShown(ghost), true);
    return ghost.object.children[0].position.toArray();
  };
  const expected = await place(false);
  assert.ok(Math.hypot(expected[0] - start.x, expected[2] - start.z) > 5);
  assert.deepEqual(await place(true), expected);
});

test('haamun voi kytkeä päälle ajossa, joka alkoi ilman sitä', async () => {
  const store = createGhostStore(fakeBox());
  await store.save(run(), 1000, 0);
  const ghost = createGhost(fakeModels(), store);
  ghost.setOn(false);
  ghost.begin();
  ghost.update(start, eye, 5);
  ghost.setOn(true);
  await ghost.load(level.id, track, 1000);
  ghost.update(start, eye, 1);
  assert.equal(isShown(ghost), true);
  const at = ghost.object.children[0].position;
  assert.ok(Math.hypot(at.x - start.x, at.z - start.z) > 5);
});

test('uusi ennätys ei tuo pois kytkettyä haamua näkyviin', async () => {
  const ghost = createGhost(fakeModels(), createGhostStore(fakeBox()));
  ghost.setOn(false);
  await ghost.record(run(), 1000, 0);
  ghost.begin();
  ghost.update(start, eye, 6);
  assert.equal(isShown(ghost), false);
});

test('haamun valinta muistetaan, ja se on aluksi päällä', () => {
  const storage = fakeStorage();
  assert.equal(createGhostChoice(() => storage).get(), ON);
  createGhostChoice(() => storage).set(OFF);
  assert.equal(createGhostChoice(() => storage).get(), OFF);
  const blocked = createGhostChoice(() => { throw new Error('estetty'); });
  blocked.set(OFF);
  assert.equal(blocked.get(), OFF);
});
