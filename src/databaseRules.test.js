import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARS } from './cars.js';
import { createRules, valueAt, withValue } from './databaseRules.js';
import { DAY, NIGHT } from './daytime.js';
import { LEVELS } from './levels.js';
import { LIFETIME, SERVER_TIME, trackKey } from './roomData.js';
import { roomRules } from './testRoom.js';

// Oikea database.rules.json tulkin (databaseRules.js) läpi. Realtime Databasen emulaattoria ei tarvita, mutta
// tulkki on oma toteutus: lopullinen tarkistus on Firebasen oma, kun säännöt julkaistaan.
const NOW = 1_800_000_000_000;
const CODE = 'ABCDEFGHJKLM';
const room = (path) => `rooms/${CODE}/${path}`;
const player = (name = 'Kettu', car = 'viima') => ({ name, car, loaded: '', left: 0, visit: 5, out: 0 });
const info = { level: 'satama', time: 'yo', race: 0, start: 0, racers: '' };
const creation = (uid = 'a', code = CODE) => ({
  [`expiry/${code}`]: NOW + LIFETIME, [`seats/${code}/0`]: uid, [`rooms/${code}/info`]: info, [`rooms/${code}/players/0`]: player(),
});
const claim = (seat, uid) => ({ [`seats/${CODE}/${seat}`]: uid, [room(`players/${seat}`)]: player(`Kuski ${uid}`) });

/** Tietokanta, jossa jokainen kirjoitus kulkee sääntöjen läpi. Väljempi tulkinta (wholePath false) ei saa hyväksyä kiellettyä. */
function database() {
  const engines = [createRules(roomRules), createRules(roomRules, { wholePath: false })];
  const db = {
    tree: null,
    now: NOW,
    ok(uid, changes) {
      const [next] = engines.map((engine) => engine.write(db.tree, changes, uid, db.now));
      db.tree = next;
    },
    no(uid, changes, message) {
      for (const engine of engines) assert.throws(() => engine.write(db.tree, changes, uid, db.now), { code: 'PERMISSION_DENIED' }, message ?? JSON.stringify(changes));
    },
    reads: (uid, path, query) => engines[0].read(db.tree, path, uid, db.now, query),
    hides(uid, path, query) {
      assert.throws(() => engines[0].read(db.tree, path, uid, db.now, query), { code: 'PERMISSION_DENIED' }, `${uid} ${path}`);
    },
  };
  return db;
}
function openRoom(...guests) {
  const db = database();
  db.ok('a', creation());
  guests.forEach((uid, i) => db.ok(uid, claim(i + 1, uid)));
  return db;
}
const startOf = (db, racers = '01', race = 1) => ({ [room('info/race')]: race, [room('info/start')]: db.now + 6000, [room('info/racers')]: racers });

test('puu muuttuu vain polun kohdalta', () => {
  const tree = withValue(null, 'a/b', 1);
  assert.deepEqual(withValue(tree, 'a/c', { d: 2, e: null }), { a: { b: 1, c: { d: 2 } } });
  assert.equal(withValue(tree, 'a/b', null), null);
  assert.equal(valueAt(tree, 'a/b/c'), null);
  assert.deepEqual(tree, { a: { b: 1 } });
});

test('tulkki on ehdoton: väärä tyyppi hylkää ja tuntematon rakenne kaatuu', () => {
  const check = (rule, tree = null) => {
    createRules({ rules: { x: { '.write': rule } } }).write(tree, { x: 1 }, 'a', 5);
    return true;
  };
  for (const rule of ['true', "auth.uid === 'a'", 'newData.val() + 1 === 2', "'ab'.matches(/^A/i) && !data.exists()", 'data.exists() ? false : now >= 5', '2 * 3 % 4 === 2']) assert.ok(check(rule), rule);
  for (const rule of ['false', 'data.val() < 5', 'newData.val()', '1 || true', "'a' < 1", 'newData.val().length === 1', 'data.parent().parent().exists()']) {
    assert.throws(() => check(rule), { code: 'PERMISSION_DENIED' }, rule);
  }
  assert.throws(() => check('tuntematon'), ReferenceError);
  assert.throws(() => check('true &'), SyntaxError);
  assert.throws(() => check('(true'), SyntaxError);
});

test('huoneen luominen, liittyminen ja ajo onnistuvat', () => {
  const db = openRoom('b', 'c', 'd');
  db.ok('a', { [room('info/level')]: 'kyla', [room('info/time')]: 'paiva' });
  db.ok('b', { [room('players/1/loaded')]: 'kyla.paiva' });
  db.ok('b', { [room('players/1/car')]: 'bmw' });
  db.ok('a', { ...startOf(db, '0123'), [`expiry/${CODE}`]: db.now + LIFETIME });
  db.ok('b', { [room('cars/1')]: 'aZ09_-'.repeat(6) });
  db.now += 100_000;
  db.ok('b', { [room('players/1/result')]: { race: 1, score: 12_000, at: SERVER_TIME } });
  db.ok('c', { [room('players/2/out')]: 1 });
  db.ok('d', { [room('players/3/left')]: SERVER_TIME });
  db.ok('d', { [room('players/3/left')]: 0 });
  assert.equal(db.reads('c', `rooms/${CODE}`).players[1].result.at, db.now);
  db.ok('a', startOf(db, '01', 2));
});

test('pelin jokainen kenttä ja auto kelpaa', () => {
  const db = openRoom();
  for (const { id } of LEVELS) {
    for (const time of [NIGHT, DAY]) {
      db.ok('a', { [room('info/level')]: id, [room('info/time')]: time });
      db.ok('a', { [room('players/0/loaded')]: trackKey(id, time) });
    }
  }
  for (const { id } of CARS) db.ok('a', { [room('players/0/car')]: id });
  for (const name of ['abc', 'Åke_Ö 77', 'ä'.repeat(16)]) db.ok('a', { [room('players/0/name')]: name });
});

test('huoneita ei voi listata, ja vain jäsen lukee huoneen', () => {
  const db = openRoom('b');
  for (const uid of [null, 'a', 'x']) {
    for (const path of ['', 'rooms', 'seats', `seats/${CODE}`, 'expiry', 'muu']) db.hides(uid, path);
  }
  for (const uid of [null, 'x']) for (const path of ['', '/info', '/players', '/players/0/name', '/cars/0']) db.hides(uid, `rooms/${CODE}${path}`);
  for (const uid of ['a', 'b']) for (const path of ['', '/info', '/players', '/cars/1']) db.reads(uid, `rooms/${CODE}${path}`);
  db.hides('b', `seats/${CODE}/0`); // toisen tunniste ei näy edes huoneessa
  assert.equal(db.reads('b', `seats/${CODE}/1`), 'b');
  assert.equal(db.reads('x', `seats/${CODE}/2`), null);
  assert.equal(db.reads('x', `expiry/${CODE}`), NOW + LIFETIME);
  db.hides(null, `expiry/${CODE}`);
  db.hides(null, `seats/${CODE}/2`);
});

test('vain vanhentuneet huoneet voi hakea siivottaviksi', () => {
  const db = openRoom();
  const query = { orderByValue: true, endAt: NOW - 1, limitToFirst: 10 };
  db.reads('x', 'expiry', query);
  db.hides(null, 'expiry', query);
  for (const bad of [{ endAt: NOW }, { endAt: NOW + LIFETIME }, { endAt: null }, { orderByValue: false }, { orderByKey: true, orderByValue: false }, { limitToFirst: 100 }, { limitToFirst: null }]) {
    db.hides('x', 'expiry', { ...query, ...bad });
  }
});

test('kirjautumaton ei kirjoita mitään', () => {
  const db = openRoom('b');
  db.no(null, creation(null, 'ZZZZZZZZZZZZ'));
  db.no(null, { [room('cars/0')]: 'A'.repeat(36) });
  db.no(null, { [`rooms/${CODE}`]: null });
  db.no(null, { [`seats/${CODE}/2`]: null });
});

test('huonetta ei voi luoda toisen nimiin, puolikkaana eikä olemassa olevan päälle', () => {
  const db = database();
  db.no('a', creation('b'));
  for (const missing of Object.keys(creation())) {
    const { [missing]: ignored, ...rest } = creation();
    if (!missing.endsWith('/info')) db.no('a', rest, missing);
  }
  for (const code of ['ABC', 'abcdefghjklm', 'ABCDEFGHJKL0', `${CODE}A`]) db.no('a', creation('a', code), code);
  for (const until of [NOW, NOW - 1, NOW + 5 * 3600_000, '1', null]) db.no('a', { ...creation(), [`expiry/${CODE}`]: until });
  db.no('a', { ...creation(), [room('info')]: { ...info, race: 3 } });
  db.no('a', { ...creation(), [`seats/${CODE}/1`]: 'a', [room('players/1')]: player() });
  db.no('a', { 'muu/tieto': 1 });
  db.ok('a', creation());
  db.no('x', creation('x'));
  db.no('x', { [`expiry/${CODE}`]: NOW + 1000 });
});

test('paikkoja on neljä, yksi pelaajaa kohti, eikä varattua saa vallata', () => {
  const db = openRoom('b', 'c', 'd');
  for (const seat of [0, 1, 2, 3, 4, 'x', '01']) db.no('e', claim(seat, 'e'), `paikka ${seat}`);
  db.no('b', claim(2, 'b'));
  const spare = openRoom('b');
  spare.no('b', claim(2, 'b')); // toista paikkaa ei saa
  spare.no('a', claim(2, 'a'));
  spare.no('c', { [`seats/${CODE}/2`]: 'c' }); // paikka ilman pelaajaa
  spare.no('c', { [room('players/2')]: player() }); // pelaaja ilman paikkaa
  spare.no('c', claim(2, 'd')); // toisen puolesta
  spare.no('c', { [`seats/ZZZZZZZZZZZZ/1`]: 'c', 'rooms/ZZZZZZZZZZZZ/players/1': player() }); // huonetta ei ole
});

test('poissa olleen paikan saa vasta puolen minuutin jälkeen', () => {
  const db = openRoom('b', 'c', 'd');
  db.ok('d', { [room('players/3/left')]: SERVER_TIME });
  db.ok('a', { [room('players/0/left')]: SERVER_TIME });
  db.now += 29_000;
  db.no('e', claim(3, 'e'));
  db.now += 2000;
  db.no('e', claim(0, 'e')); // luojan paikkaa ei saa koskaan
  db.ok('e', claim(3, 'e'));
  db.no('d', { [room('players/3/left')]: 0 });
});

test('kukin muuttaa vain omia tietojaan, ja vain luoja kenttää ja lähtöä', () => {
  const db = openRoom('b');
  db.no('b', { [room('players/0/car')]: 'bmw' });
  db.no('a', { [room('players/1/car')]: 'bmw' });
  db.no('a', { [room('players/1')]: null });
  db.no('a', { [`seats/${CODE}/1`]: null });
  db.no('b', { [room('cars/0')]: 'A'.repeat(36) });
  for (const changes of [{ [room('info/level')]: 'kyla' }, { [room('info/time')]: 'paiva' }, startOf(db), { [room('info')]: null }, { [`expiry/${CODE}`]: NOW + 9000 }]) {
    db.no('b', changes);
    db.no('x', changes);
  }
  db.no('a', { [room('info')]: null });
  db.no('x', { [`rooms/${CODE}`]: null });
  db.no('b', { [`rooms/${CODE}`]: null, [`seats/${CODE}`]: null, [`expiry/${CODE}`]: null });
  db.no('a', { [`seats/${CODE}`]: null });
});

test('vieras saa merkin kirjautumistavastaan, eikä merkkiä voi väärentää', () => {
  const guest = { uid: 'v', provider: 'anonymous' };
  const marked = (changes, seat, mark = true) => ({ ...changes, [room(`players/${seat}`)]: { ...player(), guest: mark } });
  const db = openRoom('b');
  db.no(guest, claim(2, 'v')); // vieras ilman merkkiä
  for (const mark of [false, 'true', 1, { a: true }]) db.no(guest, marked(claim(2, 'v'), 2, mark), JSON.stringify(mark));
  db.ok(guest, marked(claim(2, 'v'), 2));
  assert.equal(db.reads('b', `rooms/${CODE}`).players[2].guest, true);
  db.no(guest, { [room('players/2/guest')]: null });
  db.no(guest, { [room('players/2/guest')]: false });
  db.no(guest, { [room('players/2')]: player('Kettu') });
  db.no(guest, { [room('players/2/guest')]: null, [room('players/2/name')]: 'Kettu' });
  db.no(guest, { [room('players/1/guest')]: true });
  db.ok(guest, { [room('players/2/loaded')]: 'satama.yo' });
  db.ok(guest, { [room('players/2/left')]: SERVER_TIME });
  db.ok(guest, { [room('players/2/left')]: 0 });
  db.ok(guest, { [room('cars/2')]: 'A'.repeat(36) });

  // Tilillä kirjautunut ei voi tekeytyä vieraaksi.
  for (const provider of ['google.com', 'password']) {
    db.no({ uid: 'c', provider }, marked(claim(3, 'c'), 3));
    db.no({ uid: 'b', provider }, { [room('players/1/guest')]: true });
  }
  db.ok({ uid: 'c', provider: 'password' }, claim(3, 'c'));
  db.ok(guest, { [room('players/2')]: null, [room('cars/2')]: null, [`seats/${CODE}/2`]: null });
});

test('vieras luo huoneen vain merkittynä', () => {
  const guest = { uid: 'v', provider: 'anonymous' };
  const db = database();
  db.no(guest, creation('v'));
  db.no('a', { ...creation(), [room('players/0')]: { ...player(), guest: true } });
  db.ok(guest, { ...creation('v'), [room('players/0')]: { ...player(), guest: true } });
  db.ok(guest, { [`expiry/${CODE}`]: NOW + LIFETIME, ...startOf(db) });
});

test('vialliset ja tuntemattomat tiedot hylätään', () => {
  const db = openRoom('b');
  db.ok('a', startOf(db));
  db.now += 100_000;
  const bad = {
    'info/level': ['Satama', 'x', 5, '../x', 'a'.repeat(21)], 'info/time': ['ilta', '', 1], 'info/race': [3, 0, '1', 1.5, -1],
    'info/start': [NOW - 5, NOW + 200_000, '0', -1], 'info/racers': ['4', '01230', 5, 'x'], 'info/lisa': [1],
    'players/0/name': ['ab', 'a'.repeat(17), '<b>x</b>', 'a@b.fi', ' Kettu', 'Ket  tu', 'K\u0430ttu', '\u202euttek', 5, { a: 1 }],
    'players/0/car': ['lada', '', 1], 'players/0/loaded': ['satama', 'satama.ilta', 5, 'x'.repeat(40)],
    'players/0/left': [5, NOW, '0', -1], 'players/0/visit': [-1, 1.5, 2 ** 33, 'x'], 'players/0/out': [-1, 10_000, 0.5],
    'players/0/sahkoposti': ['a@example.com'], 'players/0': [5, 'x', { name: 'Kettu' }, { ...player(), nimi: 'Oikea Nimi' }],
    'cars/0': ['A'.repeat(35), 'A'.repeat(37), '<'.repeat(36), 5, { a: 1 }], muu: [1],
    'players/0/result': [
      5, { race: 1, score: 5 }, { race: 2, score: 5, at: SERVER_TIME }, { race: 1, score: 5, at: 1 }, { race: 1, score: -1, at: SERVER_TIME },
      { race: 1, score: 250_001, at: SERVER_TIME }, { race: 1, score: 1.5, at: SERVER_TIME }, { race: 1, score: '5', at: SERVER_TIME },
      { race: 1, score: 5, at: SERVER_TIME, lisa: 1 },
    ],
  };
  for (const [path, values] of Object.entries(bad)) for (const value of values) db.no('a', { [room(path)]: value }, `${path}: ${JSON.stringify(value)}`);
});

test('tuloksen voi antaa kerran, ajossa mukana ollut ja vasta ajon jälkeen', () => {
  const db = openRoom('b', 'c');
  const result = (race = 1, score = 100) => ({ race, score, at: SERVER_TIME });
  db.no('b', { [room('players/1/result')]: result(0) });
  db.ok('a', startOf(db));
  db.now += 20_000;
  db.no('b', { [room('players/1/result')]: result() }); // liian pian
  db.now += 60_000;
  db.no('c', { [room('players/2/result')]: result() }); // ei ollut lähdössä
  db.ok('b', { [room('players/1/result')]: result() });
  db.no('b', { [room('players/1/result')]: result(1, 200) }); // tulosta ei voi parantaa
  db.no('b', { [room('players/1/result/score')]: 200 });
  db.ok('a', startOf(db, '012', 2));
  db.now += 80_000;
  db.ok('b', { [room('players/1/result')]: result(2) });
});

test('huone poistuu viimeisen mukana ja vanhentuneena, mutta ei toisten alta', () => {
  const all = { [`rooms/${CODE}`]: null, [`seats/${CODE}`]: null, [`expiry/${CODE}`]: null };
  const leave = (seat) => ({ [room(`players/${seat}`)]: null, [room(`cars/${seat}`)]: null, [`seats/${CODE}/${seat}`]: null });
  const db = openRoom('b');
  db.no('a', all);
  db.no('b', { [room('players/1')]: null }); // tyhjä paikka ei saa jäädä varatuksi
  db.no('b', { [`seats/${CODE}/1`]: null });
  db.ok('a', leave(0));
  db.no('c', claim(2, 'c')); // luojan lähdettyä huoneeseen ei pääse
  db.no('c', claim(0, 'c'));
  db.ok('b', all);
  assert.equal(db.tree, null);

  const lost = openRoom('b');
  lost.ok('b', { [room('players/1/left')]: SERVER_TIME });
  lost.no('a', all);
  lost.now += 31_000;
  lost.ok('a', all);

  const old = openRoom('b');
  old.now += LIFETIME + 1;
  old.no('b', { [room('players/1/car')]: 'bmw' });
  old.no('b', { [room('cars/1')]: 'A'.repeat(36) });
  old.no('a', { [`expiry/${CODE}`]: old.now + 1000 }); // vanhentunutta ei herätetä
  old.no(null, all);
  old.ok('x', all);
  assert.equal(old.tree, null);
});
