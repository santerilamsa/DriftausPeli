import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { enableLogging, getDatabase } from 'firebase/database';
import { packCar } from './carState.js';
import { LEVELS } from './levels.js';
import { createOnlineRoom } from './onlineRoom.js';
import { openOnlineStore } from './onlineStore.js';
import { createTestDatabase } from './testDatabase.js';
import { roomRules } from './testRoom.js';
import { createVehicle } from './vehicle.js';

// Firebasen oikea kirjasto pientä testipalvelinta vasten (testDatabase.js).
enableLogging(() => {});
const server = await createTestDatabase(roomRules);
const apps = [];
const timers = [];
after(async () => {
  timers.forEach(clearInterval);
  await Promise.all(apps.map(deleteApp));
  server.close();
});
function connect(uid) {
  const app = initializeApp({ projectId: 'testi', databaseURL: server.urlOf(uid) }, uid);
  apps.push(app);
  const store = openOnlineStore(getDatabase(app));
  const room = createOnlineRoom({
    store, uid, levels: LEVELS,
    every: (tick) => {
      timers.push(setInterval(tick, 20));
      return timers.at(-1);
    },
  });
  return { store, room };
}
async function until(check, message) {
  for (let i = 0; i < 400 && !check(); i++) await new Promise((resolve) => { setTimeout(resolve, 10); });
  assert.ok(check(), message);
}

test('huone toimii Firebasen kirjastolla: liittyminen, ajo, autojen tilat, katko ja poistuminen', async () => {
  const [a, b, c] = ['a', 'b', 'c'].map(connect);
  const code = await a.room.create({ name: 'Kettu', car: 'viima', level: 'satama', time: 'yo' });
  await assert.rejects(b.room.join('Z'.repeat(12), { name: 'Susi', car: 'bmw' }), { code: 'huone/puuttuu' });
  await b.room.join(code, { name: 'Susi', car: 'bmw' });
  await assert.rejects(c.store.read(`rooms/${code}/players`), { code: 'PERMISSION_DENIED' });
  await assert.rejects(c.store.write({ [`rooms/${code}/info/level`]: 'kyla' }), { code: 'PERMISSION_DENIED' });
  let hidden = null;
  c.store.watch(`rooms/${code}`, () => {}, (error) => { hidden = error.code; });
  await until(() => hidden === 'PERMISSION_DENIED', 'ulkopuolinen ei saa seurata');
  a.room.setLoaded('satama.yo');
  b.room.setLoaded('satama.yo');
  await until(() => a.room.state().canStart, 'valmiina');
  assert.equal(await a.room.start(), true);
  await until(() => b.room.state().race?.number === 1, 'lähtö näkyy');
  assert.equal(a.room.state().race.start, b.room.state().race.start);

  const seen = [];
  b.room.watchCar(0, (text) => text && seen.push(text));
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  const before = server.down.length;
  for (let i = 0; i < 20; i++) {
    a.room.sendCar(packCar(createVehicle({ x: i }), false, i / 10));
    await until(() => seen.length === i + 1, `tila ${i}`);
  }
  // Tästä lasketaan kaistan kulutus: yksi tila toiselle pelaajalle ja kuittaus lähettäjälle.
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  const lengths = server.down.slice(before);
  assert.ok(Math.max(...lengths) < 130, `viestin pituus ${Math.max(...lengths)}`);

  server.drop('b');
  await until(() => a.room.state().players[1].status === 'lost', 'katko näkyy');
  await until(() => a.room.state().players[1].status !== 'lost', 'paluu näkyy');
  assert.equal(server.tree().rooms[code].players[1].left, 0);

  await a.room.leave();
  await until(() => a.room.state().code === null, 'poistui');
  await b.room.leave();
  assert.equal(server.tree(), null);
  await c.store.expired(10);
  for (const { store } of [a, b, c]) store.close();
});
