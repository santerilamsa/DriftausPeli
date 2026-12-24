import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCode, linkTo, readCode, showCode } from './roomCode.js';
import { LIFETIME, readInfo, readPlayers } from './roomData.js';
import { LEVELS } from './levels.js';
import { createTestServer } from './testRoom.js';

const KEY = 'satama.yo';
/** Huone, jossa on annetut pelaajat kenttä ladattuna. */
async function openRoom(...names) {
  const server = createTestServer();
  const players = names.map((name, i) => server.player(name, `Kuski ${i + 1}`, ['viima', 'varjo', 'supra', 'bmw'][i % 4]));
  const [host, ...guests] = players;
  const code = await host.room.create({ name: host.name, car: host.car, level: 'satama', time: 'yo' });
  for (const guest of guests) await guest.room.join(code, guest);
  await server.pass();
  for (const player of players) player.room.setLoaded(KEY);
  await server.pass();
  return { server, code, host, guests, players };
}
/** Käynnistää ajon ja odottaa, että se on kestänyt ms. */
async function race({ server, host }, ms = 90_000) {
  assert.equal(await host.room.start(), true);
  await server.pass(6000 + ms);
}
const statesOf = (player) => Object.fromEntries(player.state().race.standings.map(({ seat, state }) => [seat, state]));

test('huonekoodi on satunnainen, ja sen voi lukea koodina tai linkkinä', () => {
  const codes = new Set(Array.from({ length: 500 }, () => createCode()));
  assert.equal(codes.size, 500);
  for (const code of codes) {
    assert.match(code, /^[2-9A-HJ-NP-Z]{12}$/);
    assert.equal(readCode(showCode(code)), code);
  }
  const [code] = codes;
  assert.equal(readCode(` ${showCode(code).toLowerCase()} `), code);
  const link = linkTo(code, 'https://peli.example/?a=1#x');
  assert.equal(readCode(link), code);
  assert.equal(linkTo(null, link), 'https://peli.example/?a=1');
  for (const bad of ['', null, undefined, 'ABC', `${code}2`, 'OOOOIIII0000', '<script>alert', 'https://peli.example/?huone=x']) assert.equal(readCode(bad), null);
  assert.equal(createCode((bytes) => bytes.fill(255)), 'Z'.repeat(12));
});

test('kaksi pelaajaa näkee toisensa, ajaa ja saa saman voittajan', async () => {
  const room = await openRoom('a', 'b');
  const { server, host, guests: [guest] } = room;
  assert.deepEqual(guest.state().players.map(({ name, car, me, host: isHost, status }) => [name, car, me, isHost, status]), [
    ['Kuski 1', 'viima', false, true, 'ready'], ['Kuski 2', 'varjo', true, false, 'ready'],
  ]);
  assert.equal(guest.state().canStart, false);
  assert.equal(host.state().canStart, true);

  await host.room.start();
  await server.pass();
  const start = host.state().race.start;
  assert.equal(guest.state().race.start, start);
  assert.ok(start > server.clock + 3000);
  await server.pass(96_000);
  guest.room.finish(1, 21_000);
  await server.pass();
  assert.deepEqual(statesOf(host), { 0: 'driving', 1: 'finished' });
  assert.equal(host.state().race.done, false);
  await server.pass(5000);
  host.room.finish(1, 18_000);
  await server.pass();
  for (const player of [host, guest]) {
    const { done, winners, standings } = player.state().race;
    assert.deepEqual([done, winners, standings.map(({ score }) => score)], [true, [1], [21_000, 18_000]]);
  }
  await race(room);
  assert.equal(guest.state().race.number, 2);
  assert.deepEqual(statesOf(guest), { 0: 'driving', 1: 'driving' });
});

test('ajo käynnistyy vasta, kun kaikilla on oikea kenttä, ja vain luoja valitsee', async () => {
  const { server, host, guests: [guest] } = await openRoom('a', 'b');
  host.room.choose('metsatie', 'paiva');
  guest.room.choose('kyla', 'yo');
  await server.pass();
  assert.deepEqual([guest.state().level, guest.state().time], ['metsatie', 'paiva']);
  assert.deepEqual(guest.state().players.map(({ status }) => status), ['loading', 'loading']);
  assert.equal(await host.room.start(), false);
  host.room.setLoaded('metsatie.paiva');
  await server.pass();
  assert.equal(await host.room.start(), false);
  guest.room.setLoaded('metsatie.paiva');
  guest.room.setCar('bmw');
  await server.pass();
  assert.equal(host.state().players[1].car, 'bmw');
  assert.equal(await guest.room.start(), false);
  assert.equal(await host.room.start(), true);
  await server.pass(10_000);
  host.room.choose('satama', 'yo');
  await server.pass();
  assert.equal(guest.state().level, 'metsatie'); // kenttä ei vaihdu kesken ajon
});

test('yksin ei voi aloittaa', async () => {
  const { host } = await openRoom('a');
  assert.equal(host.state().canStart, false);
  assert.equal(await host.room.start(), false);
});

test('muita odotetaan minuutti ensimmäisen jälkeen', async () => {
  const room = await openRoom('a', 'b', 'c');
  const { server, host, guests: [first, slow] } = room;
  await race(room);
  first.room.finish(1, 100);
  await server.pass(30_000);
  host.room.finish(1, 50);
  await server.pass(29_000);
  assert.equal(host.state().race.done, false);
  await server.pass(4000);
  assert.deepEqual(statesOf(host), { 0: 'finished', 1: 'finished', 2: 'late' });
  slow.room.finish(1, 99_999); // liian myöhään
  await server.pass();
  assert.deepEqual(host.state().race.winners, [1]);
  assert.deepEqual(slow.state().race.winners, [1]);
});

test('ajo päättyy, vaikka kukaan ei tulisi maaliin, ja tasapisteillä voittajia on monta', async () => {
  const room = await openRoom('a', 'b');
  await race(room, 601_000 + 2000);
  assert.deepEqual([room.host.state().race.done, room.host.state().race.winners], [true, []]);
  await race(room);
  for (const player of room.players) player.room.finish(2, 700);
  await room.server.pass();
  assert.deepEqual(room.host.state().race.winners, [0, 1]);
});

test('lyhyt katko ei vie paikkaa, mutta pitkää ei odoteta', async () => {
  const room = await openRoom('a', 'b', 'c');
  const { server, host, guests: [short, long] } = room;
  await race(room, 40_000);
  short.store.cut();
  long.store.cut();
  await server.pass(10_000);
  assert.deepEqual(host.state().players.map(({ status }) => status), ['driving', 'lost', 'lost']);
  assert.equal(short.state().connected, false);
  assert.deepEqual(statesOf(host), { 0: 'driving', 1: 'driving', 2: 'driving' });
  short.store.restore();
  await server.pass(25_000);
  assert.deepEqual(statesOf(host), { 0: 'driving', 1: 'driving', 2: 'lost' });
  host.room.finish(1, 10);
  short.room.finish(1, 20);
  await server.pass();
  assert.deepEqual([host.state().race.done, host.state().race.winners], [true, [1]]);
  long.store.restore();
  await server.pass();
  assert.equal(host.state().race.done, true); // paluu ei avaa ajoa uudelleen
  assert.equal(host.state().players.length, 3);
});

test('katkon aikana maaliin tullut tulos lähtee, kun yhteys palaa', async () => {
  const room = await openRoom('a', 'b');
  const { server, host, guests: [guest] } = room;
  await race(room);
  guest.store.cut();
  guest.room.finish(1, 500);
  await server.pass(10_000);
  assert.equal(guest.room.sendCar('A'.repeat(36)), false);
  guest.store.restore();
  await server.pass();
  assert.equal(statesOf(host)[1], 'finished');
  assert.equal(server.tree().rooms[host.state().code].players[1].left, 0);
});

test('luojan poistuminen sulkee huoneen, mutta ajo ajetaan loppuun', async () => {
  const room = await openRoom('a', 'b', 'c');
  const { server, host, guests: [first, second] } = room;
  await race(room);
  await host.room.leave();
  await server.pass();
  assert.deepEqual([first.state().closed, statesOf(first)[0], statesOf(first)[1]], ['', 'out', 'driving']);
  assert.equal(first.state().race.standings.find(({ seat }) => seat === 0).name, 'Kuski 1');
  first.room.finish(1, 5);
  second.room.finish(1, 6);
  await server.pass();
  assert.deepEqual([first.state().race.done, first.state().race.winners, first.state().closed], [true, [2], 'host']);
  await first.room.leave();
  await second.room.leave();
  assert.equal(server.tree(), null); // viimeinen poisti huoneen
});

test('luojan yhteyden katketessa odotetaan hetki', async () => {
  const { server, host, guests: [guest] } = await openRoom('a', 'b');
  host.store.cut();
  await server.pass(20_000);
  assert.equal(guest.state().closed, '');
  host.store.restore();
  await server.pass();
  await server.pass(20_000);
  assert.equal(guest.state().closed, '');
  host.store.cut();
  await server.pass(31_000);
  assert.equal(guest.state().closed, 'host');
});

test('poistunut pelaaja jää pois, ja hänen tuloksensa säilyy', async () => {
  const room = await openRoom('a', 'b', 'c');
  const { server, host, guests: [guest, other] } = room;
  await race(room);
  guest.room.finish(1, 900);
  await server.pass();
  await guest.room.leave();
  await server.pass();
  assert.deepEqual(host.state().players.map(({ seat }) => seat), [0, 2]);
  other.room.giveUp(1);
  host.room.finish(1, 100);
  await server.pass();
  assert.deepEqual(statesOf(host), { 0: 'finished', 1: 'finished', 2: 'out' });
  assert.deepEqual(host.state().race.winners, [1]);
});

test('täysi, puuttuva, vanhentunut ja suljettu huone kerrotaan erikseen', async () => {
  const { server, code, host, guests } = await openRoom('a', 'b', 'c', 'd');
  const late = server.player('e');
  await assert.rejects(late.room.join(code, late), { code: 'huone/taynna' });
  await assert.rejects(late.room.join('2'.repeat(12), late), { code: 'huone/puuttuu' });
  guests[2].store.cut();
  await server.pass(20_000);
  await assert.rejects(late.room.join(code, late), { code: 'huone/taynna' });
  await server.pass(11_000);
  await late.room.join(code, late); // pitkään poissa olleen paikan saa toinen
  await server.pass();
  assert.deepEqual(host.state().players.map(({ name }) => name), ['Kuski 1', 'Kuski 2', 'Kuski 3', 'Kuski e']);
  guests[2].store.restore();
  await server.pass();
  assert.equal(guests[2].state().closed, 'lost');
  await guests[2].room.leave();
  assert.equal(host.state().players.length, 4);

  await host.room.leave();
  await assert.rejects(guests[2].room.join(code, guests[2]), { code: 'huone/puuttuu' });
  server.clock += 5 * LIFETIME;
  await assert.rejects(guests[2].room.join(code, guests[2]), { code: 'huone/vanha' });
});

test('sivun lataaminen uudelleen palauttaa omalle paikalle, ja vanha ikkuna väistyy', async () => {
  const room = await openRoom('a', 'b');
  const { server, code, host, guests: [guest] } = room;
  await race(room);
  const again = server.player('b', 'Kuski 2', 'supra');
  await again.room.join(code, again);
  await server.pass();
  assert.equal(guest.state().closed, 'elsewhere');
  await guest.room.leave();
  guest.store.close();
  await server.pass();
  assert.deepEqual(host.state().players.map(({ seat, car, status }) => [seat, car, status]).at(-1), [1, 'supra', 'loading']);
  assert.equal(statesOf(host)[1], 'out');
  const second = server.player('a', 'Kuski 1');
  await second.room.join(code, second);
  await server.pass();
  assert.equal(second.state().host, true);
});

test('seuraava pelaaja siivoaa vanhat huoneet, eikä uutta voi poistaa', async () => {
  const { server, code } = await openRoom('a', 'b');
  const cleaner = server.player('x');
  await cleaner.room.sweep();
  assert.ok(server.tree().rooms[code]);
  server.players.forEach(({ store }) => store !== cleaner.store && store.cut());
  server.clock += LIFETIME + 120_000;
  await cleaner.room.sweep();
  assert.equal(server.tree(), null);
});

test('ajossa oleva huone ei vanhene', async () => {
  const { server, code, host } = await openRoom('a', 'b');
  for (let i = 0; i < 10; i++) await server.pass(LIFETIME / 4);
  assert.ok(server.tree().expiry[code] > server.clock);
  assert.equal(host.state().closed, '');
});

test('hidas yhteys ei jätä liittyjää odottamaan loputtomiin', async () => {
  const server = createTestServer();
  const { createOnlineRoom } = await import('./onlineRoom.js');
  const never = () => new Promise(() => {});
  const room = createOnlineRoom({ store: { ...server.connect('a'), read: never, write: never }, uid: 'a', levels: LEVELS, timeout: 20 });
  await assert.rejects(room.join('2'.repeat(12), { name: 'Kettu', car: 'viima' }), { code: 'verkko' });
  await assert.rejects(room.create({ name: 'Kettu', car: 'viima', level: 'satama', time: 'yo' }), { code: 'verkko' });
  assert.equal(room.state().code, null);
});

test('viiveellä ja epätasaisella yhteydellä huone toimii samoin', async () => {
  const { createOnlineRoom } = await import('./onlineRoom.js');
  const server = createTestServer();
  const slow = { delay: () => 5 + Math.random() * 15, now: () => Date.now() };
  const [a, b] = ['a', 'b'].map((uid) => {
    const store = server.connect(uid, slow);
    return { store, room: createOnlineRoom({ store, uid, levels: LEVELS, every: (tick) => setInterval(tick, 10) }) };
  });
  const until = async (test) => {
    for (let i = 0; i < 200 && !test(); i++) await new Promise((resolve) => { setTimeout(resolve, 10); });
    assert.ok(test());
  };
  const code = await a.room.create({ name: 'Kettu', car: 'viima', level: 'satama', time: 'yo' });
  await b.room.join(code, { name: 'Susi', car: 'bmw' });
  a.room.setLoaded(KEY);
  b.room.setLoaded(KEY);
  await until(() => a.room.state().canStart);
  const seen = [];
  b.room.watchCar(0, (text) => text && seen.push(text));
  for (let i = 0; i < 20; i++) a.room.sendCar(String(i).padStart(36, '0'));
  await until(() => seen.length === 20);
  assert.deepEqual(seen, [...seen].sort()); // järjestys säilyy
  assert.equal(await a.room.start(), true);
  await until(() => b.room.state().race);
  await b.room.leave();
  await a.room.leave();
  assert.equal(server.tree(), null);
});

test('muiden kirjoittamat tiedot tarkistetaan ennen käyttöä', () => {
  const good = { level: 'satama', time: 'yo', race: 1, start: 5, racers: '10' };
  assert.deepEqual(readInfo(good, LEVELS).racers, [0, 1]);
  for (const bad of [null, 'x', { ...good, level: 'keksitty' }, { ...good, time: 'ilta' }, { ...good, race: -1 }, { ...good, race: 1.5 },
    { ...good, start: '5' }, { ...good, start: NaN }, { ...good, racers: '9' }, { ...good, racers: [0] }]) assert.equal(readInfo(bad, LEVELS), null);

  const [player] = readPlayers({ 1: { name: '<img src=x onerror=alert(1)>', car: 'lada', loaded: 5, left: 'nyt', visit: {}, out: -3, guest: 'ei', result: { race: 1, score: 1e9, at: 1 } }, 7: { name: 'Viides' } });
  assert.deepEqual(player, { seat: 1, name: 'Pelaaja 2', guest: false, car: 'viima', loaded: '', left: 0, visit: 0, out: 0, result: null });
  assert.equal(readPlayers({ 0: { name: 'Admin' } })[0].name, 'Pelaaja 1');
  for (const bad of [null, 5, 'x', { 0: 5 }, []]) assert.deepEqual(readPlayers(bad), []);
});
