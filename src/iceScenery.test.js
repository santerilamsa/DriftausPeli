import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createSky } from './atmosphere.js';
import { DAY, atTime } from './daytime.js';
import { BANK_PROFILE, bankHeight, planIce } from './icePlan.js';
import { createLamps } from './lamps.js';
import { LEVELS } from './levels.js';
import { distanceToRoad } from './proximity.js';
import { createRandom } from './random.js';
import { trackOf } from './track.js';
import { createWetSurfaces } from './wetSurface.js';

const level = LEVELS.find(({ id }) => id === 'jaarata');
const track = trackOf(level);
const plan = planIce(track, createRandom(19));
const { samples, room } = track;
const awayFrom = ({ x, z }) => distanceToRoad(samples, x, z, 90);
const reach = room.half + room.bank.depth; // tätä kauemmas auto ei pääse

test('rata on kokonaan jäällä ja ranta alkaa vasta vallien takaa', () => {
  for (const { position: { x, z } } of samples) {
    assert.ok(plan.shore.inland(x, z) < -reach);
    assert.equal(plan.shore.heightAt(x, z), 0);
  }
});

test('puut, varikot, mökit ja laiturit ovat autojen ulottumattomissa', () => {
  const things = plan.pits.flatMap((pit) => ['people', 'tents', 'vans', 'cars', 'fires', 'kiosks', 'lights'].flatMap((name) => pit[name]));
  for (const thing of [...things, ...plan.trees, ...plan.cabins, ...plan.docks]) assert.ok(awayFrom(thing) > reach + 2, JSON.stringify(thing));
  for (const { x, z } of plan.trees) assert.ok(plan.shore.inland(x, z) > 0, 'puut kasvavat rannalla ja saarissa');
});

test('kaksi varikkoa on eri rannoilla, ja kummallakin on väkeä, telttoja ja autoja', () => {
  assert.equal(plan.pits.length, 2);
  const [a, b] = plan.pits.map(({ tents }) => tents[0]);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 300);
  for (const { people, tents, vans, cars, lights } of plan.pits) assert.ok(people.length > 15 && tents.length > 1 && vans.length + cars.length > 3 && lights.length === 3);
});

test('aurausviitat seisovat vallilla radan molemmin puolin ja näyttävät mutkat', () => {
  for (const side of [-1, 1]) assert.ok(plan.poles.filter((pole) => pole.side === side).length * 25 > track.length);
  for (const pole of plan.poles) {
    const beyond = awayFrom(pole) - room.half;
    assert.ok(beyond > 1 && beyond < 3, `${beyond}`);
    assert.ok(bankHeight(beyond) > 0.5);
  }
});

test('valli nousee radan reunasta ja laskee takaisin hangen tasalle', () => {
  assert.equal(bankHeight(-1), 0);
  assert.equal(bankHeight(20), 0);
  assert.ok(Math.max(...BANK_PROFILE.map(([, height]) => height)) <= 1.2, 'valli ei peitä näkymää');
});

test('radan varressa ei ole katuvaloja: lamput palavat vain varikoilla', () => {
  const spots = plan.pits.flatMap(({ lights }) => lights);
  const lamps = createLamps(track, level.theme.lamps, undefined, level.theme.lampStyle, spots, false);
  assert.equal(lamps.positions.length, spots.length);
  for (const lamp of lamps.positions) assert.ok(awayFrom(lamp) > reach);
  assert.equal(lamps.burning.length, 0, 'päivällä työvalotkin ovat sammuksissa');
});

test('jään ja paljaan järven pinta kuuluvat vain jääradalle', () => {
  const surfaces = createWetSurfaces(null, null, null, null);
  const shaderOf = (look, wetness) => {
    const material = surfaces.apply(new THREE.MeshLambertMaterial(), { wetness, grain: 0.1, look });
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    material.onBeforeCompile(shader);
    return { ...shader, key: material.customProgramCacheKey() };
  };
  surfaces.setDaylight(false, false, false);
  const [ice, lake, snow] = [shaderOf('ice', 1), shaderOf('lake', 0), shaderOf('snow', 0)];
  assert.match(ice.fragmentShader, /iceMap/);
  assert.match(lake.fragmentShader, /bareIce/);
  assert.ok(!/iceMap|bareIce/.test(snow.fragmentShader));
  assert.equal(new Set([ice.key, lake.key, snow.key]).size, 3);
  surfaces.setDaylight(false, false, true);
  assert.notEqual(shaderOf('ice', 1).key, ice.key, 'kuun varjoilla on oma varjostin');
});

test('päivällä taivas on raskas, mutta lumi saa matalan auringon valon', () => {
  const { theme } = atTime(level, DAY);
  assert.ok(theme.sky.cover > 0.8);
  const [x, y, z] = theme.sun.from;
  assert.ok(y / Math.hypot(x, z) < 0.45, 'valo tulee matalalta sivulta');
  assert.ok(!/auroraMap/.test(createSky(theme, null).material.fragmentShader));
});
