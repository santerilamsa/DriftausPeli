import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { CARS } from './cars.js';
import { boardChanges } from './leaderboard.js';
import { cleanProgress } from './progressData.js';

// Tarvitsee Firestoren emulaattorin: npm run test:rules. Ilman sitä testit ohitetaan.
const skip = !process.env.FIRESTORE_EMULATOR_HOST;
const look = { paint: 'musta', rims: 'oma', rimColor: 'oma', spoiler: 'siipi', changed: 1766400000000 };
const valid = cleanProgress({
  records: { 'metsatie.p2.abc123': 12000, 'satama.p2.zz9': 1 },
  cars: { 'metsatie.p2.abc123': 'viima' },
  nick: { name: 'Yö-ajaja 7', changed: 1766400000000 },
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
    ...valid, looks, records: many(200, (i) => `kentta-${i}.p2.abc`, 9999999),
    cars: many(200, (i) => `kentta-${i}.p2.abc`, 'viima'), counters: many(500, counterId, 999999999999),
    unlocked: Array.from({ length: 200 }, (_, i) => `osa-${i}`),
  }));
});

const broken = {
  'puuttuva kenttä': ({ looks, ...rest }) => rest,
  'ylimääräinen kenttä': (data) => ({ ...data, sahkoposti: 'x' }),
  'väärä versio': (data) => ({ ...data, version: 4 }),
  'versio 2 uusilla kentillä': (data) => ({ ...data, version: 2 }),
  'ajat uudessa versiossa': (data) => ({ ...data, times: {} }),
  'vanha versio uusilla kentillä': (data) => ({ ...data, version: 1 }),
  'versio tekstinä': (data) => ({ ...data, version: '1' }),
  'ennätykset listana': (data) => ({ ...data, records: [1] }),
  'ennätyksen nimi': (data) => ({ ...data, records: { huono: 1 } }),
  'pilkku ennätyksen nimessä': (data) => ({ ...data, records: { 'a.p2.x,': 1 } }),
  'negatiivinen ennätys': (data) => ({ ...data, records: { 'a.p2.x': -1 } }),
  'liian suuri ennätys': (data) => ({ ...data, records: { 'a.p2.x': 10000000 } }),
  'ennätys desimaalina': (data) => ({ ...data, records: { 'a.p2.x': 1.5 } }),
  'ennätys tekstinä': (data) => ({ ...data, records: { 'a.p2.x': 'paljon' } }),
  'liikaa ennätyksiä': (data) => ({ ...data, records: many(201, (i) => `k${i}.p2.a`, 1) }),
  'puuttuvat autot': ({ cars, ...rest }) => rest,
  'ennätyksen auton avain': (data) => ({ ...data, cars: { huono: 'viima' } }),
  'ennätyksen auto numerona': (data) => ({ ...data, cars: { 'a.p2.x': 5 } }),
  'ennätyksen auto': (data) => ({ ...data, cars: { 'a.p2.x': '<b>' } }),
  'liikaa autoja': (data) => ({ ...data, cars: many(201, (i) => `k${i}.p2.a`, 'viima') }),
  'nimimerkin lisäkenttä': (data) => ({ ...data, nick: { ...data.nick, sahkoposti: 'x' } }),
  'nimimerkin aikaleima': (data) => ({ ...data, nick: { name: 'Kettu', changed: 'nyt' } }),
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

/** Askeleen 44 pelin tiedot, jotka ovat vielä julki, kun säännöt julkaistaan. */
const { cars: ignored, ...common } = valid;
const old = { ...common, version: 2, times: { 'metsatie.abc123': '93450.viima', 'satama.zz9': '101000.supra' } };

test('julkaistujen peliversioiden tiedot kelpaavat edelleen, ja ne voi päivittää uuteen muotoon', { skip }, async () => {
  const { nick, ...rest } = common;
  await lib.assertSucceeds(store.setDoc(ref, { ...rest, version: 1 }));
  await lib.assertSucceeds(store.setDoc(ref, old));
  for (const times of [{ huono: '93450.viima' }, { 'a.x': 93450 }, many(201, (i) => `k${i}.a`, '93450.viima')]) {
    await lib.assertFails(store.setDoc(ref, { ...old, times }));
  }
  await lib.assertSucceeds(store.setDoc(ref, valid));
});

test('nimimerkin ehdot ovat samat kuin pelissä', { skip }, async () => {
  const save = (name) => store.setDoc(ref, { ...valid, nick: { name, changed: 1 } });
  for (const name of ['', 'abc', 'Åke_Ö 77', 'ä'.repeat(16), 'Badminton']) await lib.assertSucceeds(save(name));
  for (const name of [
    'ab', 'a'.repeat(17), '<b>x</b>', 'a@b.fi', 'K\u0430ttu', 'Ke\u200bttu', '\u202euttek', 'Ket  tu', ' Kettu', 'Ket\ntu',
    'V1ttu', 'v i t t u', 'KYRPÄ', 'Admin', 'Ylläpito', 5, null,
  ]) await assert.doesNotReject(lib.assertFails(save(name)), JSON.stringify(name));
});

const key = 'metsatie.p2.abc123';
const rowId = (uid) => createHash('sha256').update(uid).digest('hex');
const placeOf = (db, uid = 'a', on = key, kind = 'scores') => store.doc(db, 'boards', on, kind, rowId(uid));
const row = { name: valid.nick.name, car: 'viima', score: 12000 };
/** Sama tapahtuma kuin pelissä: pelaajan tiedot ja tulostaulun rivit yhdessä. */
function commit(db, uid, saved, next) {
  const batch = store.writeBatch(db);
  if (next) batch.set(store.doc(db, 'players', uid), next);
  else batch.delete(store.doc(db, 'players', uid));
  for (const [kind, on, result] of boardChanges(saved, next)) {
    if (result) batch.set(placeOf(db, uid, on, kind), result);
    else batch.delete(placeOf(db, uid, on, kind));
  }
  return batch.commit();
}
const withScore = (score, car = 'viima') => ({ ...valid, records: { ...valid.records, [key]: score }, cars: car ? { [key]: car } : {} });
const rowsIn = async (kind, on) => (await store.getDocs(store.query(store.collection(own, 'boards', on, kind), store.limit(10)))).docs.map((each) => each.data());

test('pelaaja vie pisteensä listalle, parantaa niitä, vaihtaa nimen ja poistaa ne', { skip }, async () => {
  await lib.assertSucceeds(commit(own, 'a', null, valid));
  assert.deepEqual(await rowsIn('scores', 'satama.p2.zz9'), [{ name: valid.nick.name, car: '', score: 1 }]); // vanha ennätys ilman autoa
  const better = withScore(15000, 'supra');
  await lib.assertSucceeds(commit(own, 'a', valid, better));
  const renamed = { ...better, nick: { name: 'Uusi nimi', changed: 1766400000001 } };
  await lib.assertSucceeds(commit(own, 'a', better, renamed));
  assert.deepEqual(await rowsIn('scores', key), [{ name: 'Uusi nimi', car: 'supra', score: 15000 }]);
  await lib.assertSucceeds(commit(own, 'a', renamed, null));
  assert.deepEqual(await rowsIn('scores', key), []);
});

test('suurin sallittu määrä ennätyksiä mahtuu yhteen tapahtumaan', { skip }, async () => {
  const lots = { ...valid, records: many(200, (i) => `kentta-${i}.p2.abc`, 9000), cars: many(200, (i) => `kentta-${i}.p2.abc`, 'viima') };
  await lib.assertSucceeds(commit(own, 'a', null, lots));
  await lib.assertSucceeds(commit(own, 'a', lots, null));
});

test('askeleen 44 peli toimii uusilla säännöillä, ja uusi peli siirtää sen pelaajan', { skip }, async () => {
  const track = 'metsatie.abc123';
  const lap = { name: old.nick.name, car: 'viima', time: 93450 };
  const batch = store.writeBatch(own);
  batch.set(ref, old);
  batch.set(placeOf(own, 'a', track, 'times'), lap);
  batch.set(placeOf(own, 'a', 'satama.zz9', 'times'), { ...lap, car: 'supra', time: 101000 });
  await lib.assertSucceeds(batch.commit());
  const guest = store.collection(env.unauthenticatedContext().firestore(), 'boards', track, 'times');
  await lib.assertSucceeds(store.getDocs(store.query(guest, store.orderBy('time'), store.limit(10))));
  await lib.assertFails(store.getDocs(guest));
  await lib.assertFails(store.setDoc(placeOf(own, 'a', track, 'times'), { ...lap, time: 80000 }));
  const other = env.authenticatedContext('b', google).firestore();
  await lib.assertFails(store.deleteDoc(placeOf(other, 'a', track, 'times')));

  await lib.assertSucceeds(commit(own, 'a', old, valid));
  assert.deepEqual(await rowsIn('times', track), []);
  assert.deepEqual(await rowsIn('times', 'satama.zz9'), []);
  assert.deepEqual(await rowsIn('scores', key), [row]);
  await lib.assertFails(store.setDoc(placeOf(own, 'a', track, 'times'), lap)); // aikaa ei voi enää palauttaa
});

test('listaa saa lukea kuka tahansa, mutta vain rajatusti', { skip }, async () => {
  await commit(own, 'a', null, valid);
  const guest = env.unauthenticatedContext().firestore();
  const scores = store.collection(guest, 'boards', key, 'scores');
  const { docs } = await lib.assertSucceeds(store.getDocs(store.query(scores, store.orderBy('score', 'desc'), store.limit(10))));
  assert.deepEqual(docs.map((each) => each.data()), [row]);
  assert.ok(!docs[0].ref.path.endsWith('/a'));
  const better = store.query(scores, store.where('score', '>', 100), store.limit(50));
  assert.equal((await lib.assertSucceeds(store.getCountFromServer(better))).data().count, 1);
  for (const forbidden of [
    scores, store.query(scores, store.orderBy('score')), store.query(scores, store.limit(51)),
    store.query(store.collectionGroup(guest, 'scores'), store.limit(10)), store.query(store.collection(guest, 'boards'), store.limit(10)),
    store.query(store.collection(guest, 'players'), store.limit(1)),
  ]) await lib.assertFails(store.getDocs(forbidden));
  await lib.assertFails(store.getCountFromServer(scores));
  await lib.assertFails(store.getDoc(placeOf(guest)));
});

test('toisen riviin ei voi koskea, eikä epäluotettu kirjautuminen pääse listalle', { skip }, async () => {
  await commit(own, 'a', null, valid);
  const other = env.authenticatedContext('b', google).firestore();
  await store.setDoc(store.doc(other, 'players/b'), valid);
  for (const db of [other, env.unauthenticatedContext().firestore()]) {
    await lib.assertFails(store.setDoc(placeOf(db, 'a'), { ...row, score: 20000 }));
    await lib.assertFails(store.deleteDoc(placeOf(db, 'a')));
    await lib.assertFails(store.setDoc(store.doc(db, 'boards', key, 'scores', 'b'), row)); // tunniste ei ole tiiviste
  }
  await store.deleteDoc(placeOf(own));
  for (const signIn of [signedInWith('anonymous'), signedInWith('custom'), signedInWith('password', true, { 'google.com': ['1'] })]) {
    const db = env.authenticatedContext('a', signIn).firestore();
    await lib.assertFails(store.setDoc(placeOf(db), row));
    await lib.assertFails(store.deleteDoc(placeOf(db)));
  }
  await lib.assertSucceeds(store.setDoc(placeOf(own), row));
});

test('pisteet eivät voi huonontua, olla mahdottomat tai poiketa pelaajan tiedoista', { skip }, async () => {
  await commit(own, 'a', null, valid);
  await lib.assertFails(commit(own, 'a', valid, withScore(11000)));
  await lib.assertFails(store.setDoc(placeOf(own), { ...row, score: 13000 })); // ei ole pelaajan oma ennätys
  await lib.assertFails(store.setDoc(placeOf(own), { ...row, name: 'Toinen' }));
  await lib.assertFails(store.setDoc(placeOf(own), { ...row, car: 'supra' }));
  await lib.assertFails(store.setDoc(placeOf(own), { ...row, car: '' }));
  await lib.assertFails(store.setDoc(placeOf(own, 'a', 'keksitty.p2.x'), row));
  for (const [score, car] of [[250001, 'viima'], [9999999, 'viima'], [20000, 'lada']]) {
    await lib.assertSucceeds(store.setDoc(ref, withScore(score, car)));
    await assert.doesNotReject(lib.assertFails(store.setDoc(placeOf(own), { ...row, score, car })), `${score} ${car}`);
    await store.deleteDoc(placeOf(own));
    await assert.doesNotReject(lib.assertFails(store.setDoc(placeOf(own), { ...row, score, car })), `${score} ${car}`);
  }
  await store.setDoc(ref, valid);
  for (const bad of [{ ...row, sahkoposti: 'x' }, { ...row, score: '12000' }, { ...row, score: 12000.5 }, { name: row.name, score: row.score }, {}]) {
    await assert.doesNotReject(lib.assertFails(store.setDoc(placeOf(own), bad)), JSON.stringify(bad));
  }
  await lib.assertSucceeds(store.setDoc(placeOf(own), row));
});

test('jokainen pelin auto ja tuleva bmw kelpaavat', { skip }, async () => {
  for (const car of new Set([...CARS.map(({ id }) => id), 'bmw'])) {
    await env.clearFirestore();
    await lib.assertSucceeds(commit(own, 'a', null, { ...withScore(250000, car), looks: { [car]: look } }));
  }
});

test('ilman nimimerkkiä tai pelaajan tietoja listalle ei pääse', { skip }, async () => {
  await lib.assertFails(store.setDoc(placeOf(own), row));
  await store.setDoc(ref, { ...valid, nick: { name: '', changed: 5 } });
  await lib.assertFails(store.setDoc(placeOf(own), row));
  await lib.assertFails(store.setDoc(placeOf(own), { ...row, name: '' }));
});
