import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSky } from './atmosphere.js';
import { paintCanopy } from './canopy.js';
import { DAY, NIGHT, atTime, createTimeChoice } from './daytime.js';
import { createDaylight } from './daylight.js';
import { createLamps } from './lamps.js';
import { LEVELS } from './levels.js';
import { MODELS, buildModel } from './props.js';
import { recordKey } from './records.js';
import { planMountain } from './mountainPlan.js';
import { createRoad, createTrack } from './road.js';
import { paintSunShade } from './sunShade.js';
import { createWetSurfaces } from './wetSurface.js';
import { trackOf } from './track.js';
import { fakeStorage } from './testStorage.js';

const withDay = LEVELS.filter(({ day }) => day);

test('Talvitiellä ja Vuoristossa on päivä, ja kentät ilman päivää ovat valinnasta huolimatta yössä', () => {
  for (const id of ['metsatie', 'talvitie', 'vuoristo']) assert.ok(withDay.some((level) => level.id === id), id);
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

test('Vuoristossa palavat päivällä vain tunnelin valot', () => {
  const level = LEVELS.find(({ id }) => id === 'vuoristo');
  const track = trackOf(level);
  const { lamps: spots, shape } = planMountain(track);
  const { theme } = atTime(level, DAY);
  const day = createLamps(track, theme.lamps, theme.tunnel, theme.lampStyle, spots, false);
  assert.equal(day.burning.length, spots.filter(({ inside }) => inside).length);
  assert.ok(day.burning.length >= 4 && day.burning.length < day.positions.length / 3);
  for (const lamp of day.burning) assert.ok(shape.inTunnel(shape.locate(lamp.x, lamp.z, 12).index));
  const forest = createLamps(createTrack(LEVELS[0].points), LEVELS[0].theme.lamps, undefined, 'street', null, false);
  assert.deepEqual(forest.burning, []);
});

const samplesAt = (...places) => places.map(([x, z]) => ({ position: { x, z, distanceTo: () => 1.2 }, right: { x: 1, z: 0 }, tangent: { x: 0, z: -1 } }));
const reader = ({ data, size, area }) => (x, z, channel = 0) => data[(Math.floor((z - area.y) * area.z * size) * size + Math.floor((x - area.x) * area.z * size)) * 2 + channel];

test('matala aurinko venyttää puun varjon auringosta poispäin, ja rinne seuraa maaston muotoa', () => {
  const samples = samplesAt([-80, -80], [80, 80]);
  const tree = { x: 0, z: 0, height: 14, width: 1, kind: 'spruce' };
  const flat = reader(paintSunShade(samples, [tree], [10, 5, 0], () => 0));
  assert.ok(flat(-8, 0) > 150 && flat(-20, 0) > 60);
  assert.equal(flat(8, 0), 0);
  assert.equal(flat(-31, 0), 0, 'varjo loppuu latvan kohdalle');
  assert.equal(flat(-8, 8), 0);
  const uphill = reader(paintSunShade(samples, [tree], [10, 5, 0], (x) => Math.max(-x, 0) * 0.5));
  assert.equal(uphill(-17, 0), 0, 'ylärinteessä varjo on lyhyempi');
  const wall = reader(paintSunShade(samples, [], [10, 5, 0], (x) => (x > 0 && x < 6 ? 8 : 0)));
  assert.ok(wall(-8, 0) > 200, 'seinämä varjostaa');
  assert.equal(wall(-22, 0), 0);
  assert.equal(wall(20, 0), 0);
});

test('varjokartan reuna on tyhjä, jottei se veny kartan ulkopuolelle', () => {
  const trees = Array.from({ length: 400 }, (_, i) => ({ x: -140 + (i % 20) * 15, z: -140 + Math.floor(i / 20) * 15, height: 14, kind: 'spruce' }));
  const { data, size } = paintSunShade(samplesAt([-80, -80], [80, 80]), trees, [10, 5, 6], () => 0);
  for (let i = 0; i < size; i++) for (const at of [i, (size - 1) * size + i, i * size, i * size + size - 1]) assert.equal(data[at * 2], 0);
});

test('tunnelissa kuva kirkastuu ja maali tummuu, ja ulkona molemmat palautuvat', () => {
  let [paint, exposure] = [0, 0];
  const daylight = createDaylight((value) => { paint = value; }, (value) => { exposure = value; });
  daylight.update({ shade: 0, roof: 0 }, Infinity);
  assert.deepEqual([paint, exposure], [1, 1]);
  daylight.update({ shade: 0, roof: 1 }, 0.1);
  assert.ok(exposure > 1 && exposure < 1.2, 'silmä tottuu vähitellen');
  daylight.update({ shade: 1, roof: 1 }, Infinity);
  assert.ok(exposure > 1.4 && paint < 0.5);
  daylight.update({ shade: 0, roof: 0 }, Infinity);
  assert.deepEqual([paint, exposure], [1, 1]);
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

test('avoimella taivaalla ei ole harjanteita, mutta metsäkentillä on', () => {
  const skyOf = (id) => createSky(atTime(LEVELS.find((level) => level.id === id), DAY).theme, null).material.fragmentShader;
  assert.ok(!skyOf('vuoristo').includes('float ridge') && !skyOf('vuoristo').includes('vec3 wood'));
  for (const id of ['metsatie', 'talvitie']) assert.ok(skyOf(id).includes('vec3 wood'));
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
