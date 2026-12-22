import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { NICKNAME, RESERVED, RUDE, nicknameProblem, tidyNickname } from './nickname.js';

test('tavalliset nimimerkit kelpaavat', () => {
  for (const name of ['Kettu', 'Yö-ajaja 77', 'Åke_X', 'abc', 'a'.repeat(16), 'Badminton', 'Persilja']) {
    assert.equal(nicknameProblem(name), '', name);
  }
  assert.equal(tidyNickname('  Yo\u0308  kettu '), 'Yö kettu');
});

test('väärä pituus, vieraat merkit ja asiattomat nimet hylätään', () => {
  for (const name of ['', 'ab', 'a'.repeat(17)]) assert.equal(nicknameProblem(name), 'nimi/pituus');
  // Mukana HTML, sähköposti, kyrillinen а, nollan levyinen väli, suunnanvaihto, emoji ja rivinvaihto.
  for (const name of ['<b>x</b>', 'a@b.fi', 'K\u0430ttu', 'Ke\u200bttu', '\u202euttek', 'Kettu🦊', 'Ket\ntu', 'Ket  tu', '-Kettu', 'Kettu ']) {
    assert.equal(nicknameProblem(name), 'nimi/merkit', JSON.stringify(name));
  }
  for (const name of ['V1ttu', 'v i t t u', 'xFuckx', 'KYRPÄ', 'Admin', 'Ylläpito 1', 'Driftaus-Peli']) {
    assert.equal(nicknameProblem(name), 'nimi/kielletty', name);
  }
});

test('Firestoren säännöissä on samat ehdot', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  for (const part of [`'${NICKNAME}'`, `(${RUDE})`, `(${RESERVED})`]) assert.ok(rules.includes(part), part);
});
