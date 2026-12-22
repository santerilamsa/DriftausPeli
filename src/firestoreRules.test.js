import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { CARS } from './cars.js';
import { cleanProgress } from './progressData.js';

// Tarvitsee Firestoren emulaattorin: npm run test:rules. Ilman sitä testit ohitetaan.
const skip = !process.env.FIRESTORE_EMULATOR_HOST;
const look = { paint: 'musta', rims: 'oma', rimColor: 'oma', spoiler: 'siipi', changed: 1766400000000 };
const valid = cleanProgress({
  records: { 'metsatie.p2.abc123': 12000, 'satama.p2.zz9': 1 },
  counters: { abcdefgh1234: 45000, zzzzzzzz9999: 999999999999 },
  unlocked: ['siipi', 'huuli'],
  looks: { viima: look, supra: look },
});

const signedInWith = (provider, verified = true, identities = {}) =>
  ({ email_verified: verified, firebase: { sign_in_provider: provider, identities } });
const google = signedInWith('google.com');

let lib;
let store;
let env;
let own;
let ref;
before(async () => {
  if (skip) return;
  lib = await import('@firebase/rules-unit-testing');
  store = await import('firebase/firestore');
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  env = await lib.initializeTestEnvironment({ projectId: 'demo-driftauspeli', firestore: { rules } });
  own = env.authenticatedContext('a', google).firestore();
  ref = store.doc(own, 'players/a');
});
beforeEach(() => env?.clearFirestore());
after(() => env?.cleanup());

test('pelaaja luo, lukee, muuttaa ja poistaa omat tietonsa', { skip }, async () => {
  await lib.assertSucceeds(store.getDoc(ref));
  await lib.assertSucceeds(store.setDoc(ref, cleanProgress(null)));
  await lib.assertSucceeds(store.setDoc(ref, valid));
  assert.deepEqual((await lib.assertSucceeds(store.getDoc(ref))).data(), valid);
  await lib.assertSucceeds(store.deleteDoc(ref));
});

test('muiden tietoihin, listaukseen ja muihin kokoelmiin ei pääse', { skip }, async () => {
  await store.setDoc(ref, valid);
  for (const db of [env.authenticatedContext('b', google).firestore(), env.unauthenticatedContext().firestore()]) {
    const other = store.doc(db, 'players/a');
    await lib.assertFails(store.getDoc(other));
    await lib.assertFails(store.setDoc(other, valid));
    await lib.assertFails(store.deleteDoc(other));
  }
  await lib.assertFails(store.getDocs(store.collection(own, 'players')));
  await lib.assertFails(store.setDoc(store.doc(own, 'muut/a'), valid));
  await lib.assertFails(store.setDoc(store.doc(own, 'players/a/lisaa/x'), valid));
});

test('salasanatili pääsee omiin tietoihinsa, ja Google syrjäyttää salasanan', { skip }, async () => {
  const as = (token) => store.doc(env.authenticatedContext('a', token).firestore(), 'players/a');
  await lib.assertSucceeds(store.setDoc(as(signedInWith('password', false)), valid));
  await lib.assertSucceeds(store.getDoc(as(signedInWith('password', true, { email: ['a@example.com'] }))));
  await lib.assertSucceeds(store.getDoc(as(signedInWith('google.com', false))));
  for (const token of [
    signedInWith('password', false, { 'google.com': ['1'] }), signedInWith('password', true, { 'google.com': ['1'], email: ['a@example.com'] }),
    signedInWith('anonymous'), signedInWith('custom'),
  ]) {
    const own = as(token);
    await lib.assertFails(store.getDoc(own));
    await lib.assertFails(store.setDoc(own, valid));
    await lib.assertFails(store.deleteDoc(own));
  }
});

const many = (count, key, value) => Object.fromEntries(Array.from({ length: count }, (_, i) => [key(i), value]));
const counterId = (i) => `laskuri${String(i).padStart(5, '0')}`;

test('suurin sallittu määrä mahtuu sääntöjen rajoihin', { skip }, async () => {
  const looks = Object.fromEntries(CARS.map(({ id }) => [id, look]));
  await lib.assertSucceeds(store.setDoc(ref, {
    ...valid, looks, records: many(200, (i) => `kentta-${i}.p2.abc`, 9999999), counters: many(500, counterId, 999999999999),
    unlocked: Array.from({ length: 200 }, (_, i) => `osa-${i}`),
  }));
});

const broken = {
  'puuttuva kenttä': ({ looks, ...rest }) => rest,
  'ylimääräinen kenttä': (data) => ({ ...data, sahkoposti: 'x' }),
  'väärä versio': (data) => ({ ...data, version: 2 }),
  'versio tekstinä': (data) => ({ ...data, version: '1' }),
  'ennätykset listana': (data) => ({ ...data, records: [1] }),
  'ennätyksen nimi': (data) => ({ ...data, records: { huono: 1 } }),
  'pilkku ennätyksen nimessä': (data) => ({ ...data, records: { 'a.p2.x,': 1 } }),
  'negatiivinen ennätys': (data) => ({ ...data, records: { 'a.p2.x': -1 } }),
  'liian suuri ennätys': (data) => ({ ...data, records: { 'a.p2.x': 10000000 } }),
  'ennätys desimaalina': (data) => ({ ...data, records: { 'a.p2.x': 1.5 } }),
  'ennätys tekstinä': (data) => ({ ...data, records: { 'a.p2.x': 'paljon' } }),
  'liikaa ennätyksiä': (data) => ({ ...data, records: many(201, (i) => `k${i}.p2.a`, 1) }),
  'laskurin nimi': (data) => ({ ...data, counters: { LYHYT: 1 } }),
  'liian suuri laskuri': (data) => ({ ...data, counters: { abcdefgh: 1e12 } }),
  'laskuri totuusarvona': (data) => ({ ...data, counters: { abcdefgh: true } }),
  'liikaa laskureita': (data) => ({ ...data, counters: many(501, counterId, 1) }),
  'osat tekstinä': (data) => ({ ...data, unlocked: 'siipi' }),
  'osan nimi': (data) => ({ ...data, unlocked: ['<b>'] }),
  'osa numerona': (data) => ({ ...data, unlocked: [5] }),
  'tuntematon auto': (data) => ({ ...data, looks: { lada: look } }),
  'poistettu auto': (data) => ({ ...data, looks: { viima: look, karhu: look } }),
  'puutteellinen ulkonäkö': (data) => ({ ...data, looks: { viima: { paint: 'musta' } } }),
  'ulkonäkö numerona': (data) => ({ ...data, looks: { viima: { ...look, paint: 5 } } }),
  'ulkonäön lisäkenttä': (data) => ({ ...data, looks: { viima: { ...look, lisa: 'x' } } }),
};
test('vialliset tiedot hylätään luotaessa ja muutettaessa', { skip }, async () => {
  for (const [name, change] of Object.entries(broken)) {
    await assert.doesNotReject(lib.assertFails(store.setDoc(ref, change(valid))), `luonti: ${name}`);
  }
  await store.setDoc(ref, valid);
  for (const [name, change] of Object.entries(broken)) {
    await assert.doesNotReject(lib.assertFails(store.setDoc(ref, change(valid))), `muutos: ${name}`);
  }
});
