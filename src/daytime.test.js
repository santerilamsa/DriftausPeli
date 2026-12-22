import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSky } from './atmosphere.js';
import { paintCanopy } from './canopy.js';
import { DAY, NIGHT, atTime, createTimeChoice } from './daytime.js';
import { createLamps } from './lamps.js';
import { LEVELS } from './levels.js';
import { MODELS, buildModel } from './props.js';
import { recordKey } from './records.js';
import { createRoad, createTrack } from './road.js';
import { createWetSurfaces } from './wetSurface.js';
import { trackOf } from './track.js';
import { fakeStorage } from './testStorage.js';

const withDay = LEVELS.filter(({ day }) => day);

test('Metsätiellä on päivä, ja muut kentät ovat valinnasta huolimatta yössä', () => {
  assert.ok(withDay.some(({ id }) => id === 'metsatie'));
  for (const level of LEVELS) {
    assert.equal(atTime(level, NIGHT), level);
    assert.equal(Boolean(atTime(level, DAY).theme.sun), Boolean(level.day), level.id);
    assert.equal(level.theme.sun, undefined, `${level.id}: yöllä ei ole aurinkoa`);
  }
});

test('yöllä ja päivällä on sama rata, samat esineet ja sama ennätys', () => {
  for (const level of withDay) {
    const day = atTime(level, DAY);
    assert.equal(recordKey(day), recordKey(level));
    assert.deepEqual(trackOf(day).samples, trackOf(level).samples);
    for (const part of ['scenery', 'lakes', 'cabins', 'moose']) assert.equal(day.theme[part], level.theme[part]);
  }
  // Tunniste on tulostaulun avain: jos se muuttuu, kaikki Metsätien tulokset katoavat.
  assert.equal(recordKey(LEVELS[0]), 'metsatie.p3.1o293ee');
});

test('oletus on yö, ja valinta muistetaan selaimessa', () => {
  const storage = fakeStorage();
  const choice = createTimeChoice(() => storage);
  assert.equal(choice.get(), NIGHT);
  choice.set(DAY);
  assert.equal(createTimeChoice(() => storage).get(), DAY);
  choice.set(NIGHT);
  assert.equal(createTimeChoice(() => storage).get(), NIGHT);
  choice.set('jotain muuta');
  assert.equal(choice.get(), NIGHT);
});

test('valinta toimii, vaikka selain estää tallennuksen', () => {
  const choice = createTimeChoice(() => {
    throw new Error('estetty');
  });
  assert.equal(choice.get(), NIGHT);
  choice.set(DAY);
  assert.equal(choice.get(), DAY);
});

test('päivällä taivaalla on aurinko ja pilvet, ei tähtiä, kuuta eikä sadetta', () => {
  for (const level of withDay) {
    const { theme } = atTime(level, DAY);
    const { uniforms, fragmentShader } = createSky(theme, null).material;
    assert.equal(uniforms.stars, undefined);
    assert.ok(!/star|MOON|aurora/.test(fragmentShader));
    assert.ok(uniforms.sunDirection.value.y > 0);
    assert.ok(!theme.rain);
  }
  assert.match(createSky(LEVELS[0].theme, null).material.fragmentShader, /MOON/);
});

test('päivällä katuvalot ja mökkien ikkunat eivät pala, mutta tolpat ovat paikoillaan', () => {
  const track = createTrack(LEVELS[0].points);
  const lamps = createLamps(track, LEVELS[0].theme.lamps, undefined, 'street', null, false);
  assert.ok(lamps.positions.length > 40);
  assert.deepEqual(lamps.reflections({ x: 0, z: 0, heading: 0 }, 4), []);
  assert.equal(lamps.object.children.length, 3); // tolppa, varsi ja kupu ilman keilaa ja hehkua
  for (const { material } of lamps.object.children) {
    assert.ok(material.isMeshLambertMaterial);
    assert.equal(material.emissive.getHex(), 0);
  }
  const glow = (lit) => Math.max(...buildModel(MODELS.cabin(false, lit)).getAttribute('glow').array);
  assert.equal(glow(false), 0);
  assert.ok(glow(true) > 1);
});

test('puiden varjo on puun alla, venyy auringosta poispäin eikä ylety kauas', () => {
  const samples = [[-100, -100], [100, 100]].map(([x, z]) => ({ position: { x, z } }));
  const tree = { x: 0, z: 0, height: 15, radius: 2.5, density: 0.6, leaves: 0.9 };
  const shadeOf = (sun) => {
    const { data, size, area } = paintCanopy(samples, [tree], sun);
    return (x, z, channel = 0) => data[(Math.floor((z - area.y) * area.z * size) * size + Math.floor((x - area.x) * area.z * size)) * 2 + channel];
  };
  const high = shadeOf([12, 22, 8]);
  assert.ok(high(0, 0) > 60 && high(0, 0) < 200);
  assert.equal(high(30, 30), 0);
  assert.ok(high(0, 0, 1) > 180, 'lehtiä on puun alla');
  const low = shadeOf([20, 4, 0]);
  assert.ok(low(-15, 0) > 0, 'matala aurinko tekee pitkän varjon');
  assert.equal(low(15, 0), 0);
  assert.equal(high(-15, 0), 0);
});

test('päivän pinnat ovat omia varjostimiaan, joten yön pinnat pysyvät ennallaan', () => {
  const surfaces = createWetSurfaces(null, null, null, null);
  const { theme } = LEVELS[0];
  const keysOf = () => {
    const road = createRoad(trackOf(LEVELS[0]), surfaces, theme.road, theme.ground);
    return road.children.map(({ material }) => material.customProgramCacheKey());
  };
  const night = keysOf();
  surfaces.setDaylight(true);
  assert.ok(keysOf().every((key) => key.endsWith('-day')));
  surfaces.setDaylight(false);
  assert.deepEqual(keysOf(), night);
  assert.ok(night.every((key) => !key.includes('day')));
});
