import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSky } from './atmosphere.js';
import { PIT_SIDE, findRacingLine, isOutside, pitLaneAt, planCircuit } from './circuitPlan.js';
import { overlaps, planCity } from './city.js';
import { placeEdges, planMasts, planYard } from './harbour.js';
import { LEVELS } from './levels.js';
import { distanceToRoad } from './proximity.js';
import { isOffRoad, roadside } from './props.js';
import { createRandom } from './random.js';
import { EDGE_OFFSET } from './road.js';
import { findBends } from './roadsigns.js';
import { createHeightField } from './terrain.js';
import { trackOf } from './track.js';

const levelOf = (id) => {
  const level = LEVELS.find((candidate) => candidate.id === id);
  const track = trackOf(level);
  return { samples: track.samples, track, theme: level.theme };
};

test('kentällä, jolla sataa vettä tai lunta, ei ole tähtiä eikä kuuta', () => {
  for (const { id, theme } of LEVELS.filter((level) => !level.coast && !level.quarry && !level.desert)) {
    const falling = Boolean(theme.rain) || theme.scenery === 'winter';
    const { stars, overcast } = createSky(theme, null).material.uniforms;
    assert.equal(stars.value, falling ? 0 : 1, id);
    assert.equal(overcast.value > 0, falling, id);
  }
});

test('roadside: +x osoittaa tielle', () => {
  const sample = { position: { x: 0, z: 0 }, right: { x: 1, z: 0 } };
  for (const side of [-1, 1]) {
    const { x, turn } = roadside(sample, side, 10);
    assert.equal(x, side * 10);
    assert.ok(Math.abs(Math.cos(turn) + side) < 1e-9);
  }
});

test('kaupungin autot, kulkijat ja liikennevalot ovat ajettavan alueen ulkopuolella', () => {
  const { samples, track, theme } = levelOf('kaupunki');
  const { cars, walkers, signals } = planCity(track, theme, createRandom(57)).life;
  assert.ok(cars.length > 80 && walkers.length > 40 && signals.length > 16);
  for (const car of cars) assert.ok(isOffRoad(samples, car, 1.84, 4.7, EDGE_OFFSET));
  for (const walker of walkers) assert.ok(isOffRoad(samples, walker, 0.6, 0.6, EDGE_OFFSET));
  for (const signal of signals) assert.ok(isOffRoad(samples, signal, 0.2, 0.2, EDGE_OFFSET));
});

test('sataman hallit, rekat ja koneet ovat ajettavan alueen ulkopuolella', () => {
  const { samples, theme: { hall, ground: { eastEdge, northEdge } } } = levelOf('satama');
  const masts = planMasts(samples, northEdge);
  assert.ok(masts.length > 16);
  for (const mast of masts) assert.ok(isOffRoad(samples, { ...mast, turn: 0 }, 2, 2, EDGE_OFFSET));
  const { yard } = planYard(samples, masts, createRandom(21), { hall, northEdge });
  for (const [model, size] of Object.entries({ shed: [15, 35], truck: [2.8, 15.5], stacker: [4, 9], cargo: [4.6, 2.2] })) {
    assert.ok(yard[model].length > 0, model);
    for (const spot of yard[model]) {
      assert.ok(isOffRoad(samples, spot, ...size.map((side) => side * (spot.scale ?? 1)), EDGE_OFFSET), model);
      assert.ok(spot.x < eastEdge - 5 && spot.z > northEdge + 5, `${model} on laiturilla`);
    }
  }
});

test('kilparadan rakennukset, katsomot ja kalusto ovat muurien ulkopuolella eivätkä mene päällekkäin', () => {
  const { samples, track, theme } = levelOf('kilparata');
  const { lampSpots, pits, tower, pitWall, stands, banks, screens, posts, billboards, arches, bridges, brakeBoards, camp, spares, kiosks, flags, trees } = planCircuit(track, createRandom(9), theme);
  const { van: campers, ...tents } = camp;
  const groups = { lampSpots, pits, tower, pitWall, stands, banks, screens, posts, billboards, arches, bridges, brakeBoards, campers, ...tents, ...spares, kiosks, flags };
  for (const [name, places] of Object.entries(groups)) {
    assert.ok(places.length > 0, name);
    for (const spot of places) assert.ok(isOutside(track, spot, ...spot.size, 0.4), name);
  }
  const areas = Object.values(groups).flat().map(({ x, z, turn, size: [width, depth] }) => ({ x, z, width, depth, angle: turn }));
  areas.forEach((a, i) => areas.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b))));
  assert.ok(stands.length > 40 && trees.length > 500 && screens.length === 3 && arches.length === 2 && bridges.length === 4);
  for (const { x, z } of trees) assert.ok(isOutside(track, { x, z, turn: 0 }, 0, 0, 8));
  for (const lake of theme.lakes) {
    for (const { x, z } of [...areas, ...trees]) assert.ok(Math.hypot(lake.x - x, lake.z - z) > lake.radius + 2);
    assert.ok(isOutside(track, { ...lake, turn: 0 }, lake.radius * 2 + 8, lake.radius * 2 + 8, 2));
  }
  // Mastot valaisevat radan joka kohdan.
  for (const { position } of samples) assert.ok(lampSpots.some(({ x, z }) => Math.hypot(x - position.x, z - position.z) < 22));
});

test('kilparadan näkyvä reuna on siinä, mihin auto pysähtyy', () => {
  const { samples, track: { room } } = levelOf('kilparata');
  const { hasTyres, wallAt, isGate } = planCircuit({ samples, room }, createRandom(9));
  let gates = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < samples.length; i++) {
      const beyond = wallAt(side, i) - room.edgeAt(side, i);
      assert.ok(beyond > 0 && beyond < 1.3, `muuri radalla kohdassa ${i}`);
      // Muuri on kauempana vain siellä, missä sen edessä on rengasvalli.
      if (beyond > 0.081) assert.ok([-2, -1, 0, 1, 2].some((step) => hasTyres(side, i + step)));
      if (isGate(side, i)) gates++;
    }
  }
  assert.ok(gates > 4 && gates < 60);
  assert.equal(pitLaneAt(samples.length / 2, room.half), null);
  assert.ok(pitLaneAt(0, room.half)[0] > wallAt(PIT_SIDE, 0));
});

test('kilparadan ajolinja pysyy asfaltilla ja oikaisee mutkat', () => {
  const { samples, track } = levelOf('kilparata');
  const line = findRacingLine(track);
  assert.equal(line.length, samples.length);
  assert.ok(line.every((offset) => Math.abs(offset) < track.room.half - 1));
  const lengthOf = (offsets) => samples.reduce((sum, { position, right }, i) => {
    const n = (i + 1) % samples.length;
    const next = samples[n];
    return sum + Math.hypot(next.position.x + next.right.x * offsets[n] - position.x - right.x * offsets[i], next.position.z + next.right.z * offsets[n] - position.z - right.z * offsets[i]);
  }, 0);
  assert.ok(lengthOf(line) < lengthOf(line.map(() => 0)) - 10);
});

for (const id of ['metsatie', 'talvitie']) {
  const { samples, theme } = levelOf(id);

  test(`${id}: järvet eivät ulotu tielle ja niiden pohja on veden alla`, () => {
    const heightAt = createHeightField(samples, theme.lakes);
    for (const { x, z, radius } of theme.lakes) {
      for (const { position } of samples) assert.ok(Math.hypot(position.x - x, position.z - z) > radius + EDGE_OFFSET + 2);
      assert.ok(heightAt(x, z) < -1.5);
    }
    for (const { position } of samples) assert.equal(heightAt(position.x, position.z), 0);
  });

  test(`${id}: mökit ovat pihoillaan irti tiestä`, () => {
    for (const [place, side, offset] of theme.cabins) {
      const spot = roadside(samples[Math.round(place * samples.length)], side, offset);
      assert.ok(isOffRoad(samples, spot, 9, 9, EDGE_OFFSET + 1));
      assert.ok(theme.lakes.every(({ x, z, radius }) => Math.hypot(spot.x - x, spot.z - z) > radius + 7));
    }
  });
}

test('mutkat löytyvät ja niillä on suunta', () => {
  const bends = findBends(levelOf('satama').samples);
  assert.ok(bends.length > 0);
  assert.ok(bends.every(({ way }) => Math.abs(way) === 1));
});

test('etäisyys tiestä on sama kuin kaikki pisteet läpi käymällä', () => {
  const { samples } = levelOf('metsatie');
  const random = createRandom(5);
  for (let i = 0; i < 300; i++) {
    const [x, z] = [random() * 600 - 480, random() * 600 - 320];
    const exact = Math.min(...samples.map(({ position }) => Math.hypot(position.x - x, position.z - z)));
    assert.ok(Math.abs(distanceToRoad(samples, x, z, 40) - Math.min(exact, 40)) < 1e-9);
  }
});

test('radan varrella on kalustoa joka kohdassa', () => {
  /** Pisin matka (m) tietä pitkin ilman yhtään kohdetta 40 metrin päässä. */
  const longestGap = (samples, items) => {
    let [gap, longest] = [0, 0];
    for (const { position } of samples) {
      gap = items.some(({ x, z }) => Math.hypot(x - position.x, z - position.z) < 40) ? 0 : gap + 1.2;
      longest = Math.max(longest, gap);
    }
    return longest;
  };
  const { samples: harbour, theme: { hall, ground } } = levelOf('satama');
  const { yard } = planYard(harbour, planMasts(harbour, ground.northEdge), createRandom(21), { hall, northEdge: ground.northEdge });
  assert.ok(longestGap(harbour, Object.values(yard).flat()) < 30);
  const circuit = levelOf('kilparata');
  const { stands, banks, posts, billboards, kiosks, camp, spares } = planCircuit(circuit.track, createRandom(9), circuit.theme);
  assert.ok(longestGap(circuit.samples, [stands, banks, posts, billboards, kiosks, ...Object.values(camp), ...Object.values(spares)].flat()) < 30);
  const { samples, track, theme } = levelOf('kaupunki');
  const { range, life: { cars, walkers } } = planCity(track, theme, createRandom(57));
  assert.ok(longestGap([...samples.slice(range[1]), ...samples.slice(0, range[0])], [...cars, ...walkers]) < 30);
});

test('sataman betoniporsaat ja renkaat jäävät ajettavan alueen ulkopuolelle eikä reunassa ole aukkoja', () => {
  const { track } = levelOf('satama');
  const { tyres, barriers } = placeEdges(track, createRandom(21));
  assert.ok(tyres.length > 200 && barriers.length > 200);
  for (const [spots, half] of [[tyres, 0.45], [barriers, 0.3]]) {
    for (const { x, z } of spots) {
      const near = Math.min(...track.samples.map(({ position }) => Math.hypot(position.x - x, position.z - z)));
      assert.ok(near - half > EDGE_OFFSET - 0.12, `${near.toFixed(2)} m kohdassa ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
  }
  for (const [i, { position }] of track.samples.entries()) {
    if (i % 3 === 0) assert.ok([...tyres, ...barriers].some(({ x, z }) => Math.hypot(x - position.x, z - position.z) < EDGE_OFFSET + 2.5));
  }
});
