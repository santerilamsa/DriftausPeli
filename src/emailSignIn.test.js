import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmailSignIn, createUserGate } from './emailSignIn.js';

const failure = (code) => Object.assign(new Error(code), { code });

/** Kirjaa kutsut ja palauttaa sovitut vastaukset. */
function setup({ user = { verified: true, google: false }, ...failures } = {}) {
  const calls = [];
  const step = (name, result) => async () => {
    calls.push(name);
    if (failures[name]) throw failure(failures[name]);
    return result;
  };
  const service = createEmailSignIn({
    signIn: step('signIn', user), create: step('create'), sendVerification: step('sendVerification'),
    sendReset: step('sendReset'), signOut: step('signOut'),
  });
  return { service, calls };
}

test('vahvistettu tili kirjautuu sisään', async () => {
  const { service, calls } = setup();
  await service.signIn('a@example.com', 'keksitty-1234');
  assert.deepEqual(calls, ['signIn']);
});

test('vahvistamaton tili ei pääse sisään, vaan saa uuden linkin', async () => {
  for (const sendVerification of [undefined, 'auth/too-many-requests']) {
    const { service, calls } = setup({ user: { verified: false, google: false }, sendVerification });
    await assert.rejects(service.signIn('a@example.com', 'keksitty-1234'), { code: 'tili/vahvistamatta' });
    assert.deepEqual(calls, ['signIn', 'sendVerification', 'signOut']);
  }
});

test('Googleen liitettyyn tiliin ei pääse salasanalla', async () => {
  const { service, calls } = setup({ user: { verified: true, google: true } });
  await assert.rejects(service.signIn('a@example.com', 'keksitty-1234'), { code: 'tili/google' });
  assert.deepEqual(calls, ['signIn', 'signOut']);
});

test('uusi tili saa vahvistusviestin eikä jää kirjautuneeksi', async () => {
  const { service, calls } = setup();
  await service.create('a@example.com', 'keksitty-1234');
  assert.deepEqual(calls, ['create', 'sendVerification', 'signOut']);
  const failing = setup({ sendVerification: 'auth/network-request-failed' });
  await assert.rejects(failing.service.create('a@example.com', 'keksitty-1234'));
  assert.equal(failing.calls.at(-1), 'signOut');
});

test('varattu osoite ei paljastu: omistaja saa linkin salasanan vaihtoon', async () => {
  const { service, calls } = setup({ create: 'auth/email-already-in-use' });
  await service.create('a@example.com', 'keksitty-1234');
  assert.deepEqual(calls, ['create', 'sendReset']);
});

test('salasanan palautus ei paljasta puuttuvaa tiliä, muut virheet näkyvät', async () => {
  await setup({ sendReset: 'auth/user-not-found' }).service.reset('a@example.com');
  await assert.rejects(setup({ sendReset: 'auth/too-many-requests' }).service.reset('a@example.com'));
  await assert.rejects(setup({ create: 'auth/weak-password' }).service.create('a@example.com', 'x'));
});

/** Kirjautumisen tila, jota testi muuttaa. seen kerää, mitä peli saa tietää. */
function setupGate(method = 'password') {
  const session = { user: null, method };
  const seen = [];
  const gate = createUserGate({
    current: () => session.user,
    provider: async () => {
      if (session.method instanceof Error) throw session.method;
      return session.method;
    },
    signOut: async () => { session.user = null; await gate.check(); },
  });
  return { session, seen, gate, callback: (user, rejected) => seen.push([user?.uid ?? null, rejected]) };
}

test('sähköpostikirjautumisen aikana peli ei näe hylättävää tiliä', async () => {
  const { session, seen, gate, callback } = setupGate();
  await gate.check(callback);
  await assert.rejects(gate.hold(async () => {
    session.user = { uid: 'a', google: true, verified: true };
    await gate.check(callback);
    session.user = null;
    throw failure('tili/google');
  }), { code: 'tili/google' });
  assert.deepEqual(seen, [[null, undefined], [null, undefined]]);
  await gate.hold(async () => { session.user = { uid: 'b', google: false, verified: true }; });
  assert.deepEqual(seen.at(-1), ['b', undefined]);
});

test('vahvistamaton istunto ei ole kirjautunut', async () => {
  const { session, seen, gate, callback } = setupGate();
  session.user = { uid: 'a', google: false, verified: false };
  await gate.check(callback);
  assert.deepEqual(seen, [[null, undefined]]);
});

test('vanha salasanaistunto päättyy, kun tiliin on liitetty Google', async () => {
  const user = { uid: 'a', google: true, verified: true };
  const old = setupGate();
  old.session.user = user;
  await old.gate.check(old.callback);
  assert.deepEqual(old.seen, [[null, 'tili/google'], [null, undefined]]);
  for (const method of ['google.com', new Error('ei verkkoa')]) {
    const valid = setupGate(method);
    valid.session.user = user;
    await valid.gate.check(valid.callback);
    assert.deepEqual(valid.seen, [['a', undefined]]);
  }
});
