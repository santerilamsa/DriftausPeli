import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './account.js';
import { readCloudConfig } from './cloudConfig.js';
import { boardChanges } from './leaderboard.js';
import { LEVELS } from './levels.js';
import { createProgress } from './progress.js';
import { totalPoints } from './progressData.js';
import { recordKey } from './records.js';
import { fakeStorage } from './testStorage.js';

const [level] = LEVELS;
const config = { projectId: 'testi' };
const failure = (code) => Object.assign(new Error(code), { code });

/** Pilven korvike: yhteinen tietokanta ja laitekohtainen kirjautuminen. */
const createServer = () => ({ players: new Map(), boards: new Map(), writes: 0, rowWrites: 0, boardReads: 0, offline: false });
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
    async confirmUser(password) {
      cloud.confirmedWith = password;
      if (cloud.fail) throw failure(cloud.fail);
    },
    async changePassword(form) {
      cloud.changed = form;
      if (cloud.fail) throw failure(cloud.fail);
    },
    email: {
      async signIn() {
        if (cloud.fail) throw failure(cloud.fail);
        setUser({ ...cloud.pick, google: false });
      },
      async create() {
        if (cloud.fail) throw failure(cloud.fail);
        if (cloud.taken) return false;
        setUser({ ...cloud.pick, google: false });
        return true;
      },
      async reset() { if (cloud.fail) throw failure(cloud.fail); },
    },
    async deleteUser() {
      if (cloud.stuck) throw failure('auth/network-request-failed');
      setUser(null);
    },
    async board(key, uid) {
      if (server.offline) throw failure('unavailable');
      server.boardReads += 1;
      return [...(server.boards.get(`scores/${key}`) ?? [])].sort(([, a], [, b]) => b.score - a.score).slice(0, server.size ?? 10)
        .map(([id, row]) => ({ ...row, mine: id === uid }));
    },
    async countBetter(key, score) {
      return [...server.boards.get(`scores/${key}`).values()].filter((row) => row.score > score).length;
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
      for (const [kind, key, row] of boardChanges(read(), next)) {
        server.rowWrites += 1;
        const list = `${kind}/${key}`;
        const rows = server.boards.get(list) ?? new Map();
        server.boards.set(list, rows);
        if (row) rows.set(uid, row);
        else rows.delete(uid);
      }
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
  assert.deepEqual(readCloudConfig(env), { apiKey: 'k', authDomain: 'd', projectId: 'p', appId: 'i', databaseURL: '', emulator: false });
  assert.equal(readCloudConfig({ ...env, VITE_FIREBASE_EMULATOR: '1' }).emulator, false);
});

test('moninpeli tarvitsee tietokannan osoitteen, ja viallinen osoite jää pois', () => {
  const env = {
    VITE_FIREBASE_API_KEY: 'k', VITE_FIREBASE_AUTH_DOMAIN: 'd', VITE_FIREBASE_PROJECT_ID: 'p', VITE_FIREBASE_APP_ID: 'i',
  };
  const urlOf = (value) => readCloudConfig({ ...env, VITE_FIREBASE_DATABASE_URL: value }).databaseURL;
  const good = 'https://peli-default-rtdb.europe-west1.firebasedatabase.app';
  assert.equal(urlOf(good), good);
  assert.equal(urlOf(` ${good}/ `), good);
  assert.equal(urlOf('https://peli.firebaseio.com'), 'https://peli.firebaseio.com');
  for (const bad of [undefined, '', 'peli', good.replace('https', 'http'), 'https://esimerkki.fi', `${good}.esimerkki.fi`, `${good}/huoneet`]) {
    assert.equal(urlOf(bad), '', String(bad));
  }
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

  const newer = { version: 4, uusi: true };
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

const LOGIN = ['a@example.com', 'keksitty-salasana'];

test('sähköpostilla kirjautuminen yhdistää tulokset kuten Google', async () => {
  const server = createServer();
  const [one, two] = [createDevice(server), createDevice(server)];
  one.progress.finishLap(level, 100);
  two.progress.finishLap(level, 300);
  await signIn(one);
  assert.equal(await two.account.signInWithEmail(...LOGIN), true);
  await two.account.sync();
  await one.account.sync();
  assert.equal(cloudTotal(server), 400);
  assert.equal(one.progress.total(), 400);
  assert.equal(two.account.state().google, false);
  await two.account.signOut();
  assert.equal(two.account.state().signedIn, false);
  assert.equal(two.progress.total(), 0);
});

test('väärä salasana ja puuttuva tili näyttävät saman viestin', async () => {
  const one = createDevice(createServer());
  one.progress.finishLap(level, 100);
  const messages = new Set();
  for (const code of ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found']) {
    one.cloud.fail = code;
    assert.equal(await one.account.signInWithEmail(...LOGIN), false);
    messages.add(one.account.state().error);
  }
  assert.deepEqual([...messages], ['Sähköposti tai salasana on väärin.']);
  assert.equal(one.progress.uid(), null);
  assert.equal(one.progress.total(), 100);
});

test('jokaisella sähköpostin virheellä on oma suomenkielinen viesti', async () => {
  const one = createDevice(createServer());
  one.cloud.fail = 'auth/tuntematon';
  await one.account.signInWithEmail(...LOGIN);
  const general = one.account.state().error;
  for (const code of [
    'auth/invalid-email', 'auth/weak-password', 'auth/password-does-not-meet-requirements', 'auth/too-many-requests',
    'auth/quota-exceeded', 'auth/operation-not-allowed', 'auth/network-request-failed', 'tili/google',
  ]) {
    one.cloud.fail = code;
    assert.equal(await one.account.createWithEmail(...LOGIN), false);
    assert.ok(one.account.state().error && one.account.state().error !== general, code);
    assert.equal(one.account.state().notice, '');
  }
});

test('uusi tili on heti käytössä ja saa selaimen tulokset', async () => {
  const server = createServer();
  const one = createDevice(server);
  one.progress.finishLap(level, 100);
  assert.equal(await one.account.createWithEmail(...LOGIN), true);
  await one.account.sync();
  assert.equal(one.account.state().signedIn, true);
  assert.equal(one.account.state().notice, '');
  assert.equal(cloudTotal(server), 100);
});

test('varattu osoite ja palautus antavat ohjeen, joka ei jää näkyviin', async () => {
  const one = createDevice(createServer());
  one.cloud.taken = true;
  assert.equal(await one.account.createWithEmail(...LOGIN), true);
  assert.match(one.account.state().notice, /^Tiliä ei luotu/);
  assert.equal(one.account.state().signedIn, false);
  assert.equal(await one.account.resetPassword(LOGIN[0]), true);
  assert.match(one.account.state().notice, /^Jos osoitteella on tili/);
  one.account.clearMessage();
  assert.equal(one.account.state().notice, '');
});

test('ilman verkkoa sähköpostilomake kertoo virheestä eikä jää jumiin', async () => {
  const one = createDevice(createServer());
  one.cloud.noNetwork = true;
  assert.equal(await one.account.signInWithEmail(...LOGIN), false);
  assert.ok(one.account.state().error);
  assert.equal(one.account.state().busy, false);
});

test('poisto vahvistetaan salasanalla, ja väärä salasana ei poista mitään', async () => {
  const server = createServer();
  const one = createDevice(server);
  one.progress.finishLap(level, 100);
  await one.account.signInWithEmail(...LOGIN);
  await one.account.sync();
  one.cloud.fail = 'auth/invalid-credential';
  assert.equal(await one.account.remove('vaara'), false);
  assert.equal(cloudTotal(server), 100);
  one.cloud.fail = null;
  assert.equal(await one.account.remove(LOGIN[1]), true);
  assert.equal(one.cloud.confirmedWith, LOGIN[1]);
  assert.equal(server.players.size, 0);
  assert.equal(one.progress.total(), 100);
});

test('salasanan vaihto pitää pelaajan kirjautuneena ja kertoo muista laitteista', async () => {
  const one = createDevice(createServer());
  await one.account.signInWithEmail(...LOGIN);
  const form = { password: LOGIN[1], next: 'uusi-keksitty', repeat: 'uusi-keksitty' };
  one.cloud.fail = 'salasana/vaara';
  assert.equal(await one.account.changePassword(form), false);
  assert.equal(one.account.state().error, 'Nykyinen salasana on väärin.');
  one.cloud.fail = null;
  assert.equal(await one.account.changePassword(form), true);
  assert.deepEqual(one.cloud.changed, form);
  assert.equal(one.account.state().signedIn, true);
  assert.match(one.account.state().notice, /Muilla laitteilla/);
});

test('salasana ja sähköposti eivät jää selaimeen, tilaan eivätkä pilveen', async () => {
  const server = createServer();
  const states = [];
  const one = createDevice(server, { onChange: (state) => states.push(state) });
  one.progress.finishLap(level, 100);
  await one.account.createWithEmail(...LOGIN);
  await one.account.signInWithEmail(...LOGIN);
  await one.account.changePassword({ password: LOGIN[1], next: 'uusi-keksitty', repeat: 'uusi-keksitty' });
  await one.account.sync();
  const stored = Array.from({ length: one.storage.length }, (_, i) => one.storage.key(i) + one.storage.getItem(one.storage.key(i)));
  const everything = JSON.stringify([stored, states, [...server.players]]);
  for (const secret of [...LOGIN, 'uusi-keksitty']) assert.equal(everything.includes(secret), false);
});

const key = recordKey(level);
const rowsOf = (server, list = `scores/${key}`) => [...(server.boards.get(list) ?? new Map()).values()];

test('tulos pääsee tulostaululle vasta nimimerkillä, ja vain parempi muuttaa sitä', async () => {
  const server = createServer();
  const device = createDevice(server);
  device.progress.finishLap(level, 800, 'viima');
  await signIn(device);
  assert.equal(server.boards.size, 0);
  assert.equal(await device.account.setNickname('  Yö  Kettu '), true);
  assert.deepEqual(rowsOf(server), [{ name: 'Yö Kettu', car: 'viima', score: 800 }]);

  const { writes, rowWrites } = server;
  device.progress.finishLap(level, 750, 'supra');
  await device.account.sync();
  assert.deepEqual([server.writes, server.rowWrites], [writes + 1, rowWrites]);
  device.progress.finishLap(level, 900, 'supra');
  await device.account.sync();
  assert.deepEqual(rowsOf(server), [{ name: 'Yö Kettu', car: 'supra', score: 900 }]);
  device.progress.finishLap(level, 500, 'viima'); // huonompi tulos kerryttää vain pisteitä
  await device.account.sync();
  assert.equal(server.rowWrites, rowWrites + 1);
});

test('nimimerkin vaihto, rivin poisto ja tilin poisto näkyvät listalla', async () => {
  const server = createServer();
  const device = createDevice(server);
  await signIn(device);
  for (const each of LEVELS) device.progress.finishLap(each, 800, 'viima');
  await device.account.setNickname('Kettu');
  await device.account.setNickname('Susi');
  assert.equal(server.boards.size, LEVELS.length);
  assert.equal(rowsOf(server)[0].name, 'Susi');
  await device.account.setNickname('');
  for (const rows of server.boards.values()) assert.equal(rows.size, 0);
  assert.equal(device.progress.readRecord(level), 800);
  await device.account.setNickname('Susi');
  await device.account.remove();
  for (const rows of server.boards.values()) assert.equal(rows.size, 0);
  assert.equal(server.players.size, 0);
  assert.equal(device.progress.nickname(), '');
});

test('toinen laite ei palauta poistettua nimimerkkiä', async () => {
  const server = createServer();
  const [one, two] = [createDevice(server), createDevice(server)];
  await signIn(one);
  one.progress.finishLap(level, 800, 'viima');
  await one.account.setNickname('Kettu');
  await signIn(two);
  assert.equal(two.progress.nickname(), 'Kettu');
  await one.account.setNickname('');
  two.progress.finishLap(level, 950, 'viima');
  await two.account.sync();
  assert.equal(two.progress.nickname(), '');
  assert.equal(rowsOf(server).length, 0);
});

test('kelvoton nimimerkki ei tallennu, ja verkkokatko kerrotaan', async () => {
  const server = createServer();
  const device = createDevice(server);
  await signIn(device);
  assert.equal(await device.account.setNickname('<b>'), false);
  assert.match(device.account.state().error, /kirjaimia/);
  assert.equal(device.progress.nickname(), '');
  server.offline = true;
  assert.equal(await device.account.setNickname('Kettu'), false);
  assert.match(device.account.state().error, /kun yhteys palaa/);
  server.offline = false;
  await device.account.sync();
  assert.equal(server.players.get('a').nick.name, 'Kettu');
});

test('kirjautumaton katsoo listaa, ja sama lista haetaan vain kerran', async () => {
  const server = createServer();
  const player = createDevice(server);
  player.progress.finishLap(level, 800, 'viima');
  await signIn(player);
  await player.account.setNickname('Kettu');
  const viewer = createDevice(server);
  viewer.progress.finishLap(level, 950, 'viima');
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(await viewer.account.board(level), { rows: [{ name: 'Kettu', car: 'viima', score: 800, mine: false }], rank: null });
  }
  assert.equal(server.boardReads, 1);
  assert.equal(rowsOf(server).length, 1);
  server.offline = true;
  await assert.rejects(viewer.account.board(LEVELS[1]));
});

test('oma sija näkyy listalla ja sen ulkopuolella', async () => {
  const server = createServer();
  server.size = 1;
  for (const [uid, score] of [['a', 800], ['b', 950]]) {
    const device = createDevice(server);
    device.cloud.pick = { uid, name: uid };
    device.progress.finishLap(level, score, 'viima');
    await signIn(device);
    await device.account.setNickname(`Pelaaja ${uid}`);
    assert.equal((await device.account.board(level)).rank, 1);
    if (uid === 'b') continue;
    server.first = device;
  }
  server.first.progress.finishLap(level, 810, 'viima'); // tallennus tyhjentää haetun listan
  await server.first.account.sync();
  const { rows, rank } = await server.first.account.board(level);
  assert.deepEqual([rows.length, rows[0].mine, rank], [1, false, 2]);
});

test('askeleen 44 pelaajan ennätykset pääsevät listalle ja aikarivit poistuvat', async () => {
  const server = createServer();
  const old = {
    version: 2, records: { [key]: 700 }, times: { 'metsatie.x': '80000.viima' }, nick: { name: 'Kettu', changed: 5 },
    counters: { aaaaaaaa: 1500 }, unlocked: [], looks: {},
  };
  server.players.set('a', old);
  server.boards.set('times/metsatie.x', new Map([['a', { name: 'Kettu' }], ['b', { name: 'Toinen' }]]));
  const device = createDevice(server);
  await signIn(device);
  assert.deepEqual(rowsOf(server), [{ name: 'Kettu', car: '', score: 700 }]);
  assert.deepEqual(rowsOf(server, 'times/metsatie.x'), [{ name: 'Toinen' }]);
  assert.equal(cloudTotal(server), 1500);
  assert.equal(device.progress.nickname(), 'Kettu');
  assert.equal(server.players.get('a').times, undefined);
  device.progress.finishLap(level, 701, 'supra');
  await device.account.sync();
  assert.deepEqual(rowsOf(server), [{ name: 'Kettu', car: 'supra', score: 701 }]);
});
