import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from './levels.js';
import { createProgress } from './progress.js';
import { cleanProgress, mergeProgress, sameProgress, totalPoints } from './progressData.js';
import { fakeStorage } from './testStorage.js';

const [level, other] = LEVELS;
const device = () => {
  const storage = fakeStorage();
  return { storage, progress: createProgress(() => storage) };
};
const look = (changed, paint = 'musta') => ({ paint, rims: 'oma', rimColor: 'oma', spoiler: 'oma', changed });

test('ennätyksistä jää parempi, ja kaikki muu säilyy', () => {
  const a = { records: { 'a.p2.x': 5, 'b.p2.x': 9 }, counters: { aaaaaaaa: 10 }, unlocked: ['siipi'], looks: { viima: look(1) } };
  const b = { records: { 'a.p2.x': 7, 'c.p2.x': 1 }, counters: { aaaaaaaa: 4, bbbbbbbb: 3 }, unlocked: ['huuli', 'siipi'], looks: { viima: look(2, 'hopea') } };
  const merged = mergeProgress(a, b);
  assert.deepEqual(merged.records, { 'a.p2.x': 7, 'b.p2.x': 9, 'c.p2.x': 1 });
  assert.equal(totalPoints(merged), 13);
  assert.deepEqual(merged.unlocked, ['huuli', 'siipi']);
  assert.equal(merged.looks.viima.paint, 'hopea');
  assert.ok(sameProgress(merged, mergeProgress(b, a)));
  assert.ok(sameProgress(merged, mergeProgress(merged, mergeProgress(a, b))));
});

test('vialliset tiedot jäävät pois, eivätkä ne vie muita mukanaan', () => {
  for (const broken of [null, undefined, 5, 'x', [], { records: 3, counters: [1], unlocked: {}, looks: 'a' }]) {
    assert.deepEqual(cleanProgress(broken), { version: 3, records: {}, cars: {}, nick: { name: '', changed: 0 }, counters: {}, unlocked: [], looks: {} });
  }
  const clean = cleanProgress({
    records: { 'a.p2.x': 5, 'b.p2.x': '9', 'c.p2.x': -1, 'd.p2.x': 1.5, 'e.p2.x': 1e9, __proto__: 4, Huono: 1 },
    cars: { 'a.p2.x': 'viima', 'b.p2.x': 'viima', 'z.p2.x': 'viima', huono: 'viima' }, times: { 'a.x': '60000.viima' },
    nick: { name: '<b>x</b>', changed: 5 },
    counters: { aaaaaaaa: 10, bbbbbbbb: NaN, cccccccc: Infinity, x: 5 },
    unlocked: ['siipi', 7, null, '<b>'], looks: { viima: { paint: 'musta' }, varjo: { ...look(3), lisa: 1 } }, sposti: 'x',
  });
  assert.deepEqual(clean, {
    version: 3, records: { 'a.p2.x': 5 }, cars: { 'a.p2.x': 'viima' }, nick: { name: '', changed: 0 }, counters: { aaaaaaaa: 10 }, unlocked: ['siipi'], looks: { varjo: look(3) },
  });
});

test('pelistä poistetun auton valinnat eivät tule mukaan, ja muu säilyy', () => {
  const old = { records: { 'a.p2.x': 5 }, counters: { aaaaaaaa: 10 }, looks: { karhu: look(1), kulma: look(2), jyry: look(3), supra: look(4) } };
  for (const merged of [cleanProgress(old), mergeProgress(old, null), mergeProgress(null, old)]) {
    assert.deepEqual(merged.looks, { supra: look(4) });
    assert.deepEqual(merged.records, old.records);
    assert.equal(totalPoints(merged), 10);
  }
});

test('rikkinäinen tallennus ei estä pelaamista', () => {
  const { storage, progress } = device();
  for (const text of ['{', 'null', '7', '"x"', '{"counters":{"aaaaaaaa":"9"},"counter":5}']) {
    storage.setItem('driftauspeli.edistyminen', text);
    assert.equal(progress.total(), 0);
    assert.equal(progress.finishLap(level, 40), true);
    assert.equal(progress.total(), 40);
  }
});

test('jokainen maaliin ajettu kierros kerryttää pisteitä, ei vain ennätys', () => {
  const { progress } = device();
  for (const score of [300, 100, 200, 0]) progress.finishLap(level, score);
  assert.equal(progress.total(), 600);
  assert.equal(progress.readRecord(level), 300);
});

test('kaksi välilehteä kasvattaa samaa laskuria', () => {
  const { storage, progress } = device();
  const tab = createProgress(() => storage);
  progress.finishLap(level, 10);
  tab.finishLap(level, 20);
  progress.finishLap(other, 30);
  assert.equal(tab.total(), 60);
});

test('kirjautuminen siirtää selaimen tulokset tilille kerran', () => {
  const { progress } = device();
  progress.finishLap(level, 100);
  progress.signIn('a');
  progress.signIn('a');
  assert.equal(progress.total(), 100);
  progress.finishLap(level, 50);
  progress.signOut();
  assert.equal(progress.total(), 0);
  assert.equal(progress.readRecord(level), 0);
  progress.finishLap(level, 7);
  progress.signIn('a');
  assert.equal(progress.total(), 157);
  assert.equal(progress.readRecord(level), 100);
});

test('saman koneen toinen tili ei saa ensimmäisen pisteitä', () => {
  const { progress } = device();
  progress.finishLap(level, 100);
  progress.signIn('a');
  progress.signOut();
  progress.signIn('b');
  assert.equal(progress.total(), 0);
  assert.equal(progress.readRecord(level), 0);
});

test('ennätyksen auto tallentuu ennätyksen mukana', () => {
  const { progress } = device();
  progress.finishLap(level, 500, 'viima');
  progress.finishLap(level, 400, 'supra');
  assert.deepEqual(Object.values(progress.data().cars), ['viima']);
  progress.finishLap(level, 600, 'supra');
  assert.deepEqual(Object.values(progress.data().cars), ['supra']);
});

test('kahden laitteen ennätyksistä jää parempi autoineen ja nimimerkeistä uudempi', () => {
  const a = { records: { 'a.p2.x': 5, 'b.p2.x': 7, 'c.p2.x': 9 }, cars: { 'a.p2.x': 'viima', 'b.p2.x': 'viima', 'c.p2.x': 'supra' }, nick: { name: 'Vanha', changed: 1 } };
  const b = { records: { 'a.p2.x': 6, 'b.p2.x': 7, 'c.p2.x': 9 }, cars: { 'b.p2.x': 'supra' }, nick: { name: '', changed: 2 } };
  const merged = mergeProgress(a, b);
  assert.deepEqual(merged.records, { 'a.p2.x': 6, 'b.p2.x': 7, 'c.p2.x': 9 });
  assert.deepEqual(merged.cars, { 'b.p2.x': 'supra', 'c.p2.x': 'supra' }); // a:n parempi tulos on vanha: autoa ei tiedetä
  assert.deepEqual(merged.nick, { name: '', changed: 2 });
  assert.ok(sameProgress(merged, mergeProgress(b, a)));
  assert.ok(sameProgress(merged, mergeProgress(merged, a)));
});

test('askeleen 44 tallennuksesta jäävät pois vain ajat', () => {
  const { storage, progress } = device();
  progress.finishLap(level, 500);
  const old = { ...JSON.parse(storage.getItem('driftauspeli.edistyminen')), version: 2, times: { 'metsatie.x': '80000.viima' }, nick: { name: 'Kettu', changed: 5 } };
  delete old.cars;
  storage.setItem('driftauspeli.edistyminen', JSON.stringify(old));
  assert.equal(progress.readRecord(level), 500);
  assert.equal(progress.total(), 500);
  assert.equal(progress.nickname(), 'Kettu');
  assert.equal(progress.data().times, undefined);
});

test('nimimerkki kuuluu tilille eikä siirry kirjautumattomalle', () => {
  const { progress } = device();
  progress.setNickname('Haamu');
  assert.equal(progress.nickname(), '');
  progress.finishLap(level, 80, 'viima');
  progress.signIn('a');
  progress.setNickname('Haamu');
  assert.equal(progress.nickname(), 'Haamu');
  progress.keepWithoutAccount('a', progress.data('a'));
  assert.equal(progress.nickname(), '');
  assert.equal(progress.readRecord(level), 80);
  progress.signIn('b');
  assert.equal(progress.nickname(), '');
});

test('tilin poiston jälkeen kahden laitteen yhteiset pisteet lasketaan yhä kerran', () => {
  const [one, two] = [device().progress, device().progress];
  one.finishLap(level, 100);
  two.finishLap(level, 30);
  one.signIn('a');
  two.signIn('a');
  const cloud = mergeProgress(one.data(), two.data());
  one.receive('a', cloud);
  two.receive('a', cloud);
  one.keepWithoutAccount('a');
  two.keepWithoutAccount('a');
  assert.equal(one.uid(), null);
  assert.equal(one.total(), 130);
  one.signIn('b');
  two.signIn('b');
  assert.equal(totalPoints(mergeProgress(one.data(), two.data())), 130);
});
