import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGuest } from './guest.js';
import { nicknameProblem } from './nickname.js';
import { fakeStorage } from './testStorage.js';

const failure = (code) => Object.assign(new Error(code), { code });

/** Vieras ja Firebasen korvike, joka pitää kirjaa voimassa olevista tunnuksista. */
function setup({ storage = fakeStorage(), firebase = { ids: new Set(), made: 0, current: null, fail: null }, ...options } = {}) {
  const guest = createGuest({
    getStorage: () => storage,
    async load() {
      firebase.loads = (firebase.loads ?? 0) + 1;
      return {
        async signIn() {
          if (firebase.hang) await new Promise(() => {});
          if (firebase.fail) throw failure(firebase.fail);
          if (!firebase.current) firebase.ids.add((firebase.current = `v${++firebase.made}`));
          return firebase.current;
        },
        openStore: () => 'yhteys',
        async remove() {
          if (firebase.fail) throw failure(firebase.fail);
          firebase.ids.delete(firebase.current);
          firebase.current = null;
        },
      };
    },
    ...options,
  });
  return { guest, storage, firebase };
}

test('nimi tarkistetaan kuten nimimerkki ja muistetaan selaimessa', () => {
  const { guest, storage } = setup();
  for (const [name, code] of [['ab', 'nimi/pituus'], ['x'.repeat(17), 'nimi/pituus'], ['<b>Kettu</b>', 'nimi/merkit'], ['Kettu (vieras)', 'nimi/merkit'], ['Admin 5', 'nimi/kielletty']]) {
    assert.throws(() => guest.choose(name), (error) => error.code === code && Boolean(guest.explain(error)), name);
  }
  assert.equal(storage.length, 0);
  assert.equal(guest.choose('  Yö   Kulkija '), 'Yö Kulkija');
  assert.equal(setup({ storage }).guest.name(), 'Yö Kulkija');
});

test('nimeä ehdotetaan, ja selaimen sotkettu nimi ei kelpaa', () => {
  for (const value of [0, 0.5, 0.9999]) assert.equal(nicknameProblem(setup({ random: () => value }).guest.name()), '');
  const { guest, storage } = setup();
  assert.equal(guest.name(), guest.name(), 'ehdotus ei vaihdu kesken');
  storage.setItem('driftauspeli.vieras', '<script>');
  assert.equal(nicknameProblem(guest.name()), '');
});

test('estetty tallennustila ei estä pelaamista', async () => {
  const { guest } = setup({ getStorage: () => { throw new Error('estetty'); } });
  assert.equal(guest.choose('Kettu'), 'Kettu');
  assert.equal(guest.name(), 'Kettu');
  assert.equal(await guest.signIn(), 'v1');
});

test('Firebase ladataan vasta tarvittaessa, ja tunnuksia on enintään yksi', async () => {
  const { guest, storage, firebase } = setup();
  guest.name();
  await guest.remove();
  assert.equal(firebase.loads, undefined);
  assert.equal(await guest.signIn(), 'v1');
  assert.equal(await guest.signIn(), 'v1');
  assert.equal(guest.openStore(), 'yhteys');

  // Sivu ladataan uudelleen: sama tunnus, ja poisto onnistuu myös uudelta sivulta.
  const next = setup({ storage, firebase }).guest;
  assert.equal(await next.signIn(), 'v1');
  await setup({ storage, firebase }).guest.remove();
  assert.equal(firebase.ids.size, 0);
});

test('haku ja poisto kulkevat järjestyksessä', async () => {
  const { guest, firebase } = setup();
  await guest.signIn();
  const [, uid] = await Promise.all([guest.remove(), guest.signIn()]);
  assert.equal(uid, 'v2');
  assert.deepEqual([...firebase.ids], ['v2']);
});

test('epäonnistunut poisto yritetään myöhemmin uudelleen', async () => {
  const { guest, storage, firebase } = setup();
  await guest.signIn();
  firebase.fail = 'auth/network-request-failed';
  await guest.remove();
  assert.equal(firebase.ids.size, 1);
  firebase.fail = null;
  await setup({ storage, firebase }).guest.remove();
  assert.equal(firebase.ids.size, 0);
});

test('puuttuva anonyymi kirjautuminen ja verkko selitetään suomeksi', async () => {
  for (const [fail, text] of [
    ['auth/operation-not-allowed', /ei ole vielä käytössä/], ['auth/admin-restricted-operation', /ei ole vielä käytössä/],
    ['auth/configuration-not-found', /ei ole vielä käytössä/], ['auth/network-request-failed', /verkkoyhteyttä/],
  ]) {
    const { guest, firebase } = setup();
    firebase.fail = fail;
    await assert.rejects(guest.signIn(), (error) => text.test(guest.explain(error)));
    firebase.fail = null;
    assert.equal(await guest.signIn(), 'v1', 'uusi yritys onnistuu');
  }
  const { guest, firebase } = setup({ timeout: 5 });
  firebase.hang = true;
  await assert.rejects(guest.signIn(), (error) => /verkkoyhteyttä/.test(guest.explain(error)));
});
