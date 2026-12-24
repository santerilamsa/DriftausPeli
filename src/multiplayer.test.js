import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './account.js';
import { unpackCar } from './carState.js';
import { createGuest } from './guest.js';
import { LEVELS } from './levels.js';
import { createMultiplayer } from './multiplayer.js';
import { createOnlineRoom } from './onlineRoom.js';
import { createProgress } from './progress.js';
import { recordKey } from './records.js';
import { verdict } from './roomView.js';
import { createTestServer } from './testRoom.js';
import { fakeStorage } from './testStorage.js';

const HOME = 'https://peli.esimerkki/';
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise((resolve) => { setImmediate(resolve); });
};

/** Pelaaja, jonka peli vain kirjaa, mitä moninpeli siltä pyytää. */
function createPlayer(server, uid, { href = HOME, signedIn = true, nickname = signedIn ? `Kuski ${uid}` : '', offline = false } = {}) {
  const player = { uid, href, account: { signedIn, nickname }, guestIds: new Set(), guestsMade: 0, guestFails: null, storage: fakeStorage(), calls: [], received: [], states: [], track: { level: 'metsatie', time: 'yo' }, offline, open: 0 };
  const ticks = new Set();
  const log = (name) => (...values) => { player.calls.push([name, ...values]); };
  const openStore = (id, options) => {
    player.open += 1;
    const store = server.connect(id, options);
    player.store = { ...store, close() { player.open -= 1; store.close(); } };
    return player.store;
  };
  const guestId = () => [...player.guestIds][0];
  player.online = createMultiplayer({
    available: true,
    levels: LEVELS,
    identity: () => player.account,
    async connect() {
      if (player.offline) throw new Error('ei verkkoa');
      return { uid, store: openStore(uid) };
    },
    guest: createGuest({
      getStorage: () => player.storage,
      load: async () => ({
        async signIn() {
          if (player.guestFails) throw Object.assign(new Error('estetty'), { code: player.guestFails });
          if (!guestId()) player.guestIds.add(`vieras-${uid}-${++player.guestsMade}`);
          return guestId();
        },
        openStore: () => openStore(guestId(), { provider: 'anonymous' }),
        async remove() { player.guestIds.clear(); },
      }),
    }),
    game: {
      track: () => player.track, begin: log('begin'), stop: log('stop'), timeUp: log('timeUp'), prepare: () => {},
      showTrack(level, time) {
        player.track = { level, time };
        player.online.setLoaded(level, time);
      },
      receive: (seat, text, time) => text && player.received.push([seat, unpackCar(text), time]), // aluksi tieto on tyhjä
    },
    createRoom: (options) => createOnlineRoom({ ...options, every: (tick) => { ticks.add(tick); return tick; }, stop: (tick) => ticks.delete(tick) }),
    address: { get: () => player.href, set: (next) => { player.href = next; } },
    onChange: (state) => player.states.push(state),
  });
  player.tick = () => ticks.forEach((tick) => tick());
  player.step = () => player.online.state().step;
  player.count = (name) => player.calls.filter(([call]) => call === name).length;
  server.players.push(player);
  return player;
}

/** Kaksi pelaajaa samassa huoneessa: toinen liittyy linkillä. */
async function openRoom() {
  const server = createTestServer();
  const host = createPlayer(server, 'a');
  host.online.open('viima');
  await host.online.create();
  const guest = createPlayer(server, 'b', { href: host.online.link() });
  assert.equal(guest.online.invited(), true);
  guest.online.open('supra');
  await settle();
  await server.pass();
  return { server, host, guest };
}
async function startRace(room) {
  await room.host.online.start();
  await room.server.pass();
}
const VEHICLE = {
  x: 1, y: 0, z: 2, heading: 0, speed: 20, sideSpeed: 0, yawRate: 0, steer: 0, climb: 0, bank: 0, pitch: 0, roll: 0, rearSlide: 0, frontSlide: 0, rearRoll: 20,
};

test('kutsulinkki vie huoneeseen vasta kirjautumisen ja nimimerkin jälkeen', async () => {
  const { server, host } = await openRoom();
  const late = createPlayer(server, 'c', { href: host.online.link(), signedIn: false, nickname: '' });
  late.online.open('bmw');
  await settle();
  assert.equal(late.step(), 'signin');
  assert.equal(late.online.state().invited, true);
  assert.equal(late.open, 0, 'yhteys avataan vasta huoneeseen mentäessä');

  late.account = { signedIn: true, nickname: '' };
  late.online.refresh();
  assert.equal(late.step(), 'nickname');
  late.account = { signedIn: true, nickname: 'Myöhäinen' };
  late.online.refresh();
  await settle();
  assert.equal(late.step(), 'room');
  assert.deepEqual(late.online.state().room.players.map(({ name }) => name), ['Kuski a', 'Kuski b', 'Myöhäinen']);
});

test('ajo alkaa molemmilla samaan aikaan, ja tuloksista palataan samaan huoneeseen', async () => {
  const room = await openRoom();
  const { server, host, guest } = room;
  await startRace(room);
  const [[, own], [, other]] = [host, guest].map(({ calls }) => calls.find(([name]) => name === 'begin'));
  assert.equal(own.seat, 0);
  assert.equal(other.seat, 1);
  assert.deepEqual(own.grid, [{ seat: 0, car: 'viima' }, { seat: 1, car: 'supra' }]);
  assert.deepEqual(own.grid, other.grid);
  assert.equal(host.online.time(), guest.online.time());
  assert.ok(host.online.time() < 0);

  host.online.send(VEHICLE, true, 0.1);
  assert.equal(guest.received.length, 0, 'ennen lähtöä ei lähetetä mitään');
  await server.pass(20_000);
  host.online.send(VEHICLE, true, 0.1);
  for (let i = 0; i < 4; i++) {
    server.clock += 50;
    host.online.send(VEHICLE, true, 0.05);
  }
  await settle();
  assert.equal(guest.received.length, 3, 'kymmenen kertaa sekunnissa');
  const [[seat, state]] = guest.received;
  assert.equal(seat, 0);
  assert.equal(state.braking, true);
  assert.ok(Math.abs(state.speed - 20) < 0.1);

  await server.pass(40_000); // säännöt hylkäävät mahdottoman nopean kierroksen
  host.online.finish(5000, true);
  await server.pass(1000);
  assert.equal(host.step(), 'results');
  assert.equal(host.online.state().record, true);
  assert.equal(guest.step(), 'room');
  assert.equal(verdict(host.online.state().room), 'Odotetaan muita maaliin.');
  guest.online.finish(7000, false);
  await server.pass(1000);
  assert.equal(verdict(host.online.state().room), 'Kuski b voitti.');
  assert.equal(verdict(guest.online.state().room), 'Voitit!');

  host.online.again();
  guest.online.again();
  await server.pass();
  assert.equal(host.step(), 'room');
  await startRace(room);
  assert.equal(host.count('begin'), 2);
  assert.equal(guest.count('begin'), 2);
});

test('ajo päättyy ajan loputtua, ja keskeyttänyt palaa huoneeseen', async () => {
  const room = await openRoom();
  const { server, host, guest } = room;
  await startRace(room);
  await server.pass(90_000);
  host.online.finish(100, false);
  await server.pass(1000);
  assert.equal(guest.count('timeUp'), 0);
  await server.pass(64_000);
  assert.equal(guest.count('timeUp'), 1);
  assert.equal(guest.step(), 'results');
  assert.equal(verdict(guest.online.state().room), 'Kuski a voitti.');

  host.online.again();
  guest.online.again();
  await server.pass();
  await startRace(room);
  await server.pass(20_000);
  guest.online.giveUp();
  await server.pass();
  assert.equal(guest.step(), 'room');
  assert.equal(guest.online.racing(), false);
  assert.equal(host.online.racing(), true);
  assert.equal(host.online.isHere(1), false);
  assert.equal(guest.count('begin'), 2, 'keskeytetty ajo ei ala uudelleen');
});

test('luojan poistuminen vie muut takaisin alkuun ja kertoo syyn', async () => {
  const { server, host, guest } = await openRoom();
  await host.online.close();
  await server.pass();
  assert.equal(guest.step(), 'entry');
  assert.match(guest.online.state().message, /luoja poistui/);
  assert.equal(guest.href, HOME, 'huone poistuu osoitteesta');
  assert.equal(host.href, HOME);
  assert.equal(host.open, 0, 'yhteys vapautuu');
  assert.equal(server.tree()?.rooms ?? null, null);
});

test('uloskirjautuminen poistaa huoneesta', async () => {
  const { server, host, guest } = await openRoom();
  guest.account = { signedIn: false, nickname: '' };
  guest.online.refresh();
  await server.pass();
  assert.equal(guest.step(), 'signin');
  assert.equal(host.online.state().room.players.length, 1);
});

test('virheet kerrotaan, ja uusi yritys onnistuu', async () => {
  const server = createTestServer();
  const player = createPlayer(server, 'a', { offline: true });
  player.online.open('viima');
  await player.online.create();
  assert.equal(player.step(), 'entry');
  assert.match(player.online.state().message, /ei saada yhteyttä/);
  player.offline = false;
  await player.online.join('höpö');
  assert.match(player.online.state().message, /12 merkkiä/);
  await player.online.join('AAAA-BBBB-CCCC');
  assert.match(player.online.state().message, /ei löytynyt/);
  await player.online.create();
  assert.equal(player.step(), 'room');
  assert.equal(player.online.state().message, '');
});

test('peruttu liittyminen ei vie huoneeseen eikä jätä paikkaa varatuksi', async () => {
  const { server, host } = await openRoom();
  const other = createPlayer(server, 'c');
  other.online.open('viima');
  const joining = other.online.join(host.online.link());
  assert.notEqual(other.online.state().busy, '');
  other.online.leave();
  await joining;
  await server.pass();
  assert.equal(other.step(), 'entry');
  assert.equal(other.online.inRoom(), false);
  assert.equal(host.online.state().room.players.length, 2);
});

test('vieras pääsee kutsulinkistä suoraan huoneeseen, ja muut näkevät hänet vieraana', async () => {
  const { server, host } = await openRoom();
  const guest = createPlayer(server, 'v', { href: host.online.link(), signedIn: false });
  guest.online.open('bmw');
  await settle();
  assert.equal(guest.step(), 'signin');
  assert.equal(guest.guestsMade, 0, 'tunnusta ei haeta ennen kuin pelaaja valitsee vieraan');
  await guest.online.playAsGuest(' x ');
  assert.match(guest.online.state().message, /3–16 merkkiä/);
  assert.equal(guest.guestsMade, 0);
  await guest.online.playAsGuest('Kuski a'); // sama nimi kuin huoneen luojalla
  await settle();
  await server.pass();
  assert.equal(guest.step(), 'room');
  assert.deepEqual(host.online.state().room.players.map(({ name, guest: isGuest }) => [name, isGuest]), [['Kuski a', false], ['Kuski b', false], ['Kuski a', true]]);
  assert.equal(guest.online.guestName(), 'Kuski a');

  await guest.online.close();
  await settle();
  assert.equal(guest.open, 0);
  assert.equal(guest.guestIds.size, 0, 'tunnus poistuu moninpelin mukana');
  assert.equal(host.online.state().room.players.length, 2);
});

test('vieras luo huoneen, ajaa ja voittaa', async () => {
  const server = createTestServer();
  const host = createPlayer(server, 'v', { signedIn: false });
  host.online.open('viima');
  await host.online.playAsGuest('Kettu');
  assert.equal(host.step(), 'entry');
  assert.equal(host.online.state().guest, 'Kettu');
  await host.online.create();
  const friend = createPlayer(server, 'b', { href: host.online.link() });
  friend.online.open('supra');
  await settle();
  await server.pass();
  await startRace({ server, host });
  await server.pass(90_000);
  host.online.finish(7000, false);
  friend.online.finish(5000, false);
  await server.pass(1000);
  assert.equal(verdict(host.online.state().room), 'Voitit!');
  assert.equal(verdict(friend.online.state().room), 'Kettu (vieras) voitti.');
});

test('jos vieraana ei pääse, syy kerrotaan ja kutsu odottaa kirjautumista', async () => {
  const { server, host } = await openRoom();
  const player = createPlayer(server, 'c', { href: host.online.link(), signedIn: false });
  player.guestFails = 'auth/admin-restricted-operation';
  player.online.open('viima');
  await player.online.playAsGuest('Kettu');
  assert.equal(player.step(), 'signin');
  assert.equal(player.online.state().busy, '');
  assert.match(player.online.state().message, /ei ole vielä käytössä/);
  player.account = { signedIn: true, nickname: 'Tilillinen' };
  player.online.refresh();
  await settle();
  assert.equal(player.step(), 'room');
  assert.equal(player.online.state().message, '');
  assert.equal(player.online.state().room.players.find(({ me }) => me).guest, false);
});

test('kirjautuminen vaihtaa vieraan yhteyden tiliin ja poistaa tunnuksen', async () => {
  const server = createTestServer();
  const player = createPlayer(server, 'a', { signedIn: false });
  player.online.open('viima');
  await player.online.playAsGuest('Kettu');
  await player.online.create();
  const old = player.guestIds.size;
  player.account = { signedIn: true, nickname: 'Tilillinen' };
  player.online.refresh();
  await settle();
  assert.equal(old, 1);
  assert.equal(player.guestIds.size, 0);
  assert.equal(player.open, 0);
  assert.equal(server.tree(), null, 'vieraan huone sulkeutuu');
  assert.equal(player.step(), 'entry');
  assert.equal(player.online.state().guest, '');
  await player.online.create();
  assert.deepEqual(player.online.state().room.players.map(({ name, guest }) => [name, guest]), [['Tilillinen', false]]);
});

test('vieras voi vaihtaa nimensä tai perua', async () => {
  const player = createPlayer(createTestServer(), 'a', { signedIn: false });
  player.online.open('viima');
  await player.online.playAsGuest('Kettu');
  player.online.leaveGuest();
  await settle();
  assert.equal(player.step(), 'signin');
  assert.equal(player.guestIds.size, 0);
  const entering = player.online.playAsGuest('Susi');
  assert.notEqual(player.online.state().busy, '');
  player.online.leave();
  await entering;
  await settle();
  assert.equal(player.step(), 'signin');
  assert.equal(player.guestIds.size, 0, 'peruttu tunnus ei jää Firebaseen');
});

test('vieraan ennätys pysyy selaimessa ja siirtyy tilille kirjautuessa', async () => {
  const [level] = LEVELS;
  const progress = createProgress(() => player.storage);
  const saved = new Map();
  let notify;
  let connections = 0;
  const account = createAccount({
    progress, config: { projectId: 'testi' },
    async load() {
      connections += 1;
      return { connectCloud: async () => ({
        onUser(callback) { (notify = callback)(null); },
        signIn: async () => notify({ uid: 'tili', name: 'Testi', google: true }),
        async update(uid, change) {
          const next = change(saved.get(uid) ?? null);
          if (next) saved.set(uid, structuredClone(next));
        },
      }) };
    },
    onChange(state) {
      player.account = state;
      player.online.refresh();
    },
  });
  const player = createPlayer(createTestServer(), 'tili', { signedIn: false });
  player.account = account.state();
  player.online.open('viima');
  await player.online.playAsGuest('Kettu');
  assert.equal(progress.finishLap(level, 8000, 'viima'), true);
  await account.sync();
  assert.equal(connections, 0, 'vieraan tuloksista ei avata yhteyttä pilveen');
  assert.equal(saved.size, 0);
  assert.equal(progress.uid(), null);

  await account.signIn();
  await account.sync();
  await settle();
  assert.equal(saved.get('tili').records[recordKey(level)], 8000);
  assert.equal(saved.get('tili').nick.name, '', 'vieraan nimestä ei tule tilin nimimerkkiä');
  assert.equal(progress.readRecord(level), 8000);
  assert.equal(player.guestIds.size, 0);
});

test('voittaja kerrotaan pelaajan omasta näkökulmasta', () => {
  const room = (seat, winners, done = true) => ({ seat, race: { done, winners, standings: [{ seat: 0, name: 'Kettu' }, { seat: 1, name: 'Susi' }] } });
  assert.equal(verdict(room(0, [0])), 'Voitit!');
  assert.equal(verdict(room(1, [0])), 'Kettu voitti.');
  assert.equal(verdict(room(1, [0, 1])), 'Tasapeli. Olet yksi voittajista.');
  assert.equal(verdict(room(2, [0, 1])), 'Tasapeli.');
  assert.equal(verdict(room(0, [])), 'Kukaan ei ehtinyt maaliin.');
  assert.equal(verdict(room(0, [], false)), 'Odotetaan muita maaliin.');
});
