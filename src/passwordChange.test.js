import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PASSWORD_ERRORS, createPasswordChange } from './passwordChange.js';

const failure = (code) => Object.assign(new Error(code), { code });
const FORM = { password: 'vanha-keksitty', next: 'uusi-keksitty', repeat: 'uusi-keksitty' };

/** Kirjaa kutsut. during muuttaa pelaajaa tunnistautumisen aikana. */
function setup({ user = { uid: 'a', google: false }, during = {}, reauthenticate, update } = {}) {
  const calls = [];
  const step = (name, code, after = () => {}) => async (value) => {
    calls.push([name, value]);
    if (code) throw failure(code);
    after();
  };
  const change = createPasswordChange({
    current: () => user,
    reauthenticate: step('reauthenticate', reauthenticate, () => { user = during && { ...user, ...during }; }),
    update: step('update', update),
  });
  return { calls, change: (form = {}) => change({ ...FORM, ...form }) };
}

test('nykyinen salasana tarkistetaan ennen vaihtoa', async () => {
  const { calls, change } = setup();
  await change();
  assert.deepEqual(calls, [['reauthenticate', FORM.password], ['update', FORM.next]]);
});

test('virheellinen lomake ei lähetä mitään', async () => {
  const cases = [
    [{ password: '' }, 'salasana/nykyinen-puuttuu'],
    [{ next: 'seitsem', repeat: 'seitsem' }, 'salasana/lyhyt'],
    [{ repeat: 'uusi-keksittx' }, 'salasana/eri'],
    [{ next: FORM.password, repeat: FORM.password }, 'salasana/sama'],
  ];
  for (const [form, code] of cases) {
    const { calls, change } = setup();
    await assert.rejects(change(form), { code });
    assert.deepEqual(calls, []);
  }
});

test('kahdeksan merkkiä riittää, eikä välilyöntejä poisteta', async () => {
  const { calls, change } = setup();
  await change({ next: ' kuusi6 ', repeat: ' kuusi6 ' });
  assert.deepEqual(calls.at(-1), ['update', ' kuusi6 ']);
});

test('Google-tilille ei aseteta salasanaa', async () => {
  const before = setup({ user: { uid: 'a', google: true } });
  await assert.rejects(before.change(), { code: 'salasana/google' });
  assert.deepEqual(before.calls, []);

  const linkedElsewhere = setup({ during: { google: true } });
  await assert.rejects(linkedElsewhere.change(), { code: 'salasana/google' });
  assert.equal(linkedElsewhere.calls.length, 1);
});

test('väärä nykyinen salasana ei vaihda mitään', async () => {
  for (const reauthenticate of ['auth/invalid-credential', 'auth/wrong-password']) {
    const { calls, change } = setup({ reauthenticate });
    await assert.rejects(change(), { code: 'salasana/vaara' });
    assert.equal(calls.length, 1);
  }
});

test('salasana ei vaihdu, jos pelaaja vaihtuu tai kirjautuu ulos kesken', async () => {
  for (const during of [{ uid: 'b' }, null]) {
    const { calls, change } = setup({ during });
    await assert.rejects(change(), { code: 'salasana/kirjaudu' });
    assert.equal(calls.length, 1);
  }
  await assert.rejects(setup({ user: null }).change(), { code: 'salasana/kirjaudu' });
});

test('yhteysvirhe kertoo, onko vaihto voinut ehtiä', async () => {
  const offline = 'auth/network-request-failed';
  await assert.rejects(setup({ reauthenticate: offline }).change(), { code: offline });
  await assert.rejects(setup({ update: offline }).change(), { code: 'salasana/epavarma' });
});

test('vanhentunut kirjautuminen neuvotaan, ja muut virheet säilyvät', async () => {
  for (const update of ['auth/requires-recent-login', 'auth/user-token-expired']) {
    await assert.rejects(setup({ update }).change(), { code: 'salasana/kirjaudu' });
  }
  await assert.rejects(setup({ reauthenticate: 'auth/user-token-expired' }).change(), { code: 'salasana/kirjaudu' });
  await assert.rejects(setup({ reauthenticate: 'auth/too-many-requests' }).change(), { code: 'auth/too-many-requests' });
  await assert.rejects(setup({ update: 'auth/weak-password' }).change(), { code: 'auth/weak-password' });
});

test('virheissä ja niiden teksteissä ei ole salasanoja', async () => {
  const { change } = setup({ reauthenticate: 'auth/wrong-password' });
  const reason = await change().catch((error) => error);
  const text = JSON.stringify([reason.message, reason.code, reason.cause, PASSWORD_ERRORS[reason.code]]);
  assert.ok(PASSWORD_ERRORS[reason.code]);
  for (const secret of [FORM.password, FORM.next]) assert.ok(!text.includes(secret));
});
