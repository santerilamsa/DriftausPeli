import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './account.js';
import { readCloudConfig } from './cloudConfig.js';
import { LEVELS } from './levels.js';
import { createProgress } from './progress.js';
import { totalPoints } from './progressData.js';
import { fakeStorage } from './testStorage.js';

const [level] = LEVELS;
const config = { projectId: 'testi' };
const failure = (code) => Object.assign(new Error(code), { code });

/** Pilven korvike: yhteinen tietokanta ja laitekohtainen kirjautuminen. */
const createServer = () => ({ players: new Map(), writes: 0, offline: false });
function createDevice(server, { storage = fakeStorage(), user = null, ...options } = {}) {
  const progress = createProgress(() => storage);
  let notify;
  const setUser = (next) => {
    user = next;
    notify(user);
  };
  const cloud = {
    loads: 0,
    pick: { uid: 'a', name: 'Testi' },
    fail: null,
    beforeWrite: null,
    onUser(callback) {
      notify = callback;
      queueMicrotask(() => callback(user));
    },
    async signIn() {
      if (cloud.fail) throw failure(cloud.fail);
      setUser(cloud.pick);
    },
    async signOut() { setUser(null); },
    async confirmUser() { if (cloud.fail) throw failure(cloud.fail); },
    async deleteUser() {
      if (cloud.stuck) throw failure('auth/network-request-failed');
      setUser(null);
    },
    async update(uid, change) {
      if (server.offline) throw failure('unavailable');
      const read = () => structuredClone(server.players.get(uid) ?? null);
      let next = change(read());
      if (cloud.beforeWrite) {
        cloud.beforeWrite();
        cloud.beforeWrite = null;
        next = change(read());
      }
      if (next === undefined) return;
      server.writes += 1;
      if (next === null) server.players.delete(uid);
      else server.players.set(uid, structuredClone(next));
    },
  };
  const account = createAccount({
    progress, config,
    load: async () => {
      cloud.loads += 1;
      if (cloud.noNetwork) throw new TypeError('verkko');
      return { connectCloud: async () => cloud };
    },
    ...options,
  });
  return { account, progress, cloud, storage };
}
const signIn = async ({ account }) => {
  await account.signIn();
  await account.sync();
};
const cloudTotal = (server, uid = 'a') => totalPoints(server.players.get(uid));

test('ilman asetuksia ei ladata mitään ja tulokset jäävät selaimeen', async () => {
  const { account, progress, cloud } = createDevice(createServer(), { config: null });
  progress.finishLap(level, 100);
  await account.sync();
  await account.prepare();
  assert.equal(account.state().available, false);
  assert.equal(cloud.loads, 0);
  assert.equal(progress.readRecord(level), 100);
});

test('puuttuva tai tyhjä asetus poistaa kirjautumisen käytöstä', () => {
  const env = {
    VITE_FIREBASE_API_KEY: 'k', VITE_FIREBASE_AUTH_DOMAIN: 'd', VITE_FIREBASE_PROJECT_ID: 'p', VITE_FIREBASE_APP_ID: 'i',
  };
  assert.equal(readCloudConfig(undefined), null);
  for (const key of Object.keys(env)) {
    assert.equal(readCloudConfig({ ...env, [key]: '' }), null);
    assert.equal(readCloudConfig({ ...env, [key]: undefined }), null);
  }
  assert.deepEqual(readCloudConfig(env), { apiKey: 'k', authDomain: 'd', projectId: 'p', appId: 'i', emulator: false });
  assert.equal(readCloudConfig({ ...env, VITE_FIREBASE_EMULATOR: '1' }).emulator, false);
});

test('kirjautumaton ei lataa Firebasea kierroksen jälkeen', async () => {
  const { account, progress, cloud } = createDevice(createServer());
  progress.finishLap(level, 100);
  await account.sync();
  assert.equal(cloud.loads, 0);
});

test('kahden laitteen pisteet lasketaan kerran, vaikka tallennus toistuu', async () => {
  const server = createServer();
  const [one, two] = [createDevice(server), createDevice(server)];
  one.progress.finishLap(level, 100);
  two.progress.finishLap(level, 300);
  await signIn(one);
  await signIn(two);
  for (let i = 0; i < 3; i++) for (const { account } of [one, two]) await account.sync();
  assert.equal(cloudTotal(server), 400);
  assert.equal(one.progress.total(), 400);
  assert.equal(two.progress.total(), 400);
  assert.equal(one.progress.readRecord(level), 300);
  await one.account.signOut();
  await signIn(one);
  assert.equal(one.progress.total(), 400);
  assert.equal(one.account.state().save, 'saved');
});

test('muuttumattomia tietoja ei kirjoiteta uudelleen', async () => {
  const server = createServer();
  const one = createDevice(server);
  one.progress.finishLap(level, 100);
  await signIn(one);
  const { writes } = server;
  await one.account.sync();
  assert.equal(server.writes, writes);
});

test('toisen laitteen samanaikainen tallennus ja sen aikana ajettu kierros säilyvät', async () => {
  const server = createServer();
  const [one, two] = [createDevice(server), createDevice(server)];
  await signIn(one);
  await signIn(two);
  one.progress.finishLap(level, 100);
  one.cloud.beforeWrite = () => {
    server.players.get('a').counters.muulaite1 = 50;
    one.progress.finishLap(level, 5);
  };
  const first = one.account.sync();
  await first;
  await one.account.sync();
  assert.equal(cloudTotal(server), 155);
  assert.equal(one.progress.total(), 155);
});

test('verkkokatkon aikana ajetut kierrokset siirtyvät pilveen myöhemmin', async () => {
  const server = createServer();
  const one = createDevice(server);
  await signIn(one);
  server.offline = true;
  one.progress.finishLap(level, 100);
  await one.account.sync();
  assert.equal(one.account.state().save, 'failed');
  assert.equal(one.progress.readRecord(level), 100);
  server.offline = false;
  await one.account.sync();
  assert.equal(one.account.state().save, 'saved');
  assert.equal(cloudTotal(server), 100);
});

test('sivun avaus ilman verkkoa: tilin tulokset näkyvät, ja uusi yritys onnistuu', async () => {
  const server = createServer();
  const one = createDevice(server);
  one.progress.finishLap(level, 100);
  await signIn(one);
  const again = createDevice(server, { storage: one.storage, user: { uid: 'a', name: '' } });
  again.cloud.noNetwork = true;
  await again.account.sync();
  assert.equal(again.account.state().signedIn, true);
  assert.equal(again.account.state().save, 'failed');
  again.progress.finishLap(level, 20);
  assert.equal(again.progress.total(), 120);
  again.cloud.noNetwork = false;
  await again.account.sync();
  assert.equal(cloudTotal(server), 120);
});

test('jumiin jäänyt tallennus aikakatkaistaan', async () => {
  const server = createServer();
  const one = createDevice(server, { timeout: 20 });
  await signIn(one);
  const { update } = one.cloud;
  one.cloud.update = () => new Promise(() => {});
  await one.account.sync();
  assert.equal(one.account.state().save, 'failed');
  one.cloud.update = update;
  one.progress.finishLap(level, 10);
  await one.account.sync();
  assert.equal(cloudTotal(server), 10);
});

test('vialliset pilvitiedot korjataan, uudemman pelin tietoja ei kirjoiteta yli', async () => {
  const server = createServer();
  server.players.set('a', { version: 1, records: 'x', counters: { aaaaaaaa: '5', bbbbbbbb: 7 } });
  const one = createDevice(server);
  one.progress.finishLap(level, 100);
  await signIn(one);
  assert.equal(cloudTotal(server), 107);
  assert.equal(server.players.get('a').counters.aaaaaaaa, undefined);

  const newer = { version: 2, uusi: true };
  server.players.set('a', newer);
  await one.account.sync();
  assert.deepEqual(server.players.get('a'), newer);
  assert.equal(one.account.state().save, 'failed');
  assert.equal(one.progress.total(), 107);
});

test('kirjautumisen virheet näytetään, peruminen ei ole virhe', async () => {
  const one = createDevice(createServer());
  one.progress.finishLap(level, 100);
  one.cloud.fail = 'auth/popup-blocked';
  await one.account.signIn();
  assert.match(one.account.state().error, /esti/);
  one.cloud.fail = 'auth/popup-closed-by-user';
  await one.account.signIn();
  assert.equal(one.account.state().error, '');
  assert.equal(one.account.state().busy, false);
  assert.equal(one.progress.total(), 100);
});

test('muualla päättynyt kirjautuminen palauttaa kirjautumattoman tilan', async () => {
  const server = createServer();
  const one = createDevice(server);
  one.progress.finishLap(level, 100);
  await signIn(one);
  const again = createDevice(server, { storage: one.storage });
  await again.account.sync();
  assert.equal(again.account.state().signedIn, false);
  assert.equal(again.account.state().save, 'idle');
  await signIn(again);
  assert.equal(again.progress.total(), 100);
});

test('pilvitietojen poisto jättää tulokset selaimeen, eikä toinen laite palauta niitä', async () => {
  const server = createServer();
  const [one, two] = [createDevice(server), createDevice(server)];
  one.progress.finishLap(level, 100);
  await signIn(one);
  await signIn(two);
  two.progress.finishLap(level, 30);
  await two.account.sync();
  await one.account.remove();
  assert.equal(server.players.size, 0);
  assert.equal(one.account.state().signedIn, false);
  assert.equal(one.progress.total(), 130); // myös toisen laitteen pisteet tulivat mukaan
  await two.account.sync();
  assert.equal(server.players.size, 0);
  assert.equal(two.account.state().signedIn, false);
  assert.equal(two.progress.total(), 130);
  one.cloud.pick = two.cloud.pick = { uid: 'uusi', name: '' };
  await signIn(one);
  await signIn(two);
  assert.equal(cloudTotal(server, 'uusi'), 130);
});

test('poiston peruminen ei poista mitään', async () => {
  const server = createServer();
  const one = createDevice(server);
  one.progress.finishLap(level, 100);
  await signIn(one);
  one.cloud.fail = 'auth/popup-closed-by-user';
  await one.account.remove();
  assert.equal(cloudTotal(server), 100);
  assert.equal(one.account.state().signedIn, true);
});

test('jos vain tili jää poistamatta, siitä kerrotaan', async () => {
  const server = createServer();
  const one = createDevice(server);
  one.progress.finishLap(level, 100);
  await signIn(one);
  one.cloud.stuck = true;
  await one.account.remove();
  assert.equal(server.players.size, 0);
  assert.match(one.account.state().error, /mutta tiliä ei/);
  assert.equal(one.progress.total(), 100);
});
