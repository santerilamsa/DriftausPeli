import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers, edgeGap, nearestSample } from './barriers.js';
import { CARS, handlingOf } from './cars.js';
import { createChaseCamera } from './chaseCamera.js';
import { DAY, atTime } from './daytime.js';
import { LEVELS } from './levels.js';
import { planTowers } from './parkingCity.js';
import { LAYERS, bakeParking, createFloor, inHall } from './parkingLight.js';
import { BEAMS, BUILDING, CEILING, DECK, SLOT, planParking } from './parkingPlan.js';
import { RAMPS, zoneOf } from './parkingRoom.js';
import { CRASH, createRace } from './race.js';
import { createRandom } from './random.js';
import { trackOf } from './track.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const level = LEVELS.find(({ id }) => id === 'parkkitalo');
const track = trackOf(level);
const { samples, room, length } = track;
const count = samples.length;
const plan = planParking(track, createRandom(23));
const DT = 1 / 60;
const at = (share) => Math.round(share * count) % count;
/** Auto näytepisteen i kohdalla, across metriä oikealla, keula turn radiaania radan suunnasta. */
const place = (i, across = 0, turn = 0, speed = 0, handling = undefined) => {
  const { position, right, tangent } = samples[i];
  return Object.assign(createVehicle({ x: position.x + right.x * across, y: position.y, z: position.z + right.z * across, heading: Math.atan2(-tangent.x, -tangent.z) + turn }, handling), { speed });
};

test('halli ja katto ovat täysin tasaisia, ja vain rampit nousevat ja laskevat', () => {
  samples.forEach(({ position, grade }, i) => {
    const zone = zoneOf(i / count);
    if (zone === 'hall') assert.ok(Math.abs(position.y) < 0.01 && Math.abs(grade) < 0.005, `halli ${i}`);
    if (zone === 'deck') assert.ok(Math.abs(position.y - DECK) < 1e-6 && Math.abs(grade) < 1e-6, `katto ${i}`);
    assert.ok(Math.abs(grade) < 0.08, `jyrkkyys ${grade}`);
  });
  // Rampit alkavat vasta hallin seinien ulkopuolelta, joten lattia ja auto ovat samalla korkeudella.
  for (const { position } of samples) if (position.y > 0.01 && position.y < DECK - 0.01) assert.ok(!inHall(position), `${position.x}, ${position.z}`);
  const shares = ['hall', 'up', 'deck', 'down'].map((zone) => samples.filter((_, i) => zoneOf(i / count) === zone).length / count);
  assert.ok(shares[0] > 0.35 && shares[2] > 0.35, shares.join(' '));
});

test('kerrokset eivät ole ajettavilla kohdilla päällekkäin: paikka kertoo aina yksiselitteisesti korkeuden', () => {
  // Kahden eri korkeudella olevan kohdan ajettavat alueet eivät kohtaa missään ylhäältä katsottuna.
  for (let i = 0; i < count; i += 2) {
    for (let j = i + 1; j < count; j += 2) {
      if (Math.min(j - i, count - j + i) * 1.2 < 60) continue;
      const [a, b] = [samples[i].position, samples[j].position];
      const widest = [i, j].reduce((sum, n) => sum + Math.max(room.edgeAt(-1, n), room.edgeAt(1, n)), 0);
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > widest + 2, `${i} ja ${j}`);
    }
  }
  samples.forEach(({ position }, i) => {
    const zone = zoneOf(i / count);
    if (zone === 'hall') assert.ok(inHall(position), `hallin kohta ${i} on seinien sisällä`);
    if (zone === 'deck') assert.ok(!inHall(position) && position.x > BUILDING.hall, `katon kohta ${i}`);
  });
});

test('rata on luisuun leveä, ja reuna on kaikkialla yhtenäinen', () => {
  for (const side of [-1, 1]) {
    samples.forEach((_, i) => {
      const edge = room.edgeAt(side, i);
      assert.ok(edge >= 7.3, `${edge}`);
      assert.ok(Math.abs(edge - room.edgeAt(side, (i + 1) % count)) < 0.4, `reuna ${i}`);
      const { x, z } = room.wallNormal(side, i);
      assert.ok(Math.abs(Math.hypot(x, z) - 1) < 1e-9);
      assert.ok((x * samples[i].right.x + z * samples[i].right.z) * -side > 0.85, `normaali ${i}`);
    });
  }
});

test('rakenteet ja autot eivät ole radalla, ja reunassa on koko matkalla jotain näkyvää', () => {
  for (const { x, z, size } of plan.columns) assert.ok(plan.clearance.gapAt(x, z) > size / 2 + 0.3);
  for (const { x, z } of plan.cars.filter((car) => car.y < 1 || car.x > BUILDING.hall)) assert.ok(plan.clearance.gapAt(x, z) > 2.6);
  for (const { x, z, width, length: deep } of plan.houses) assert.ok(plan.clearance.gapAt(x, z) > Math.min(width, deep) / 2 || x < BUILDING.hall);
  for (const { x, y, z } of plan.posts) assert.ok(y < DECK || x < BUILDING.hall || plan.clearance.gapAt(x, z) > 0.5, `lamppu ${x}, ${z}`);
  assert.ok(plan.columns.length > 40 && plan.columns.filter(({ striped }) => striped).length > 25);
  const items = Object.values(plan.edges).flat();
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i += 3) {
      if (!['hall', 'deck'].includes(zoneOf(i / count)) || !['hall', 'deck'].includes(zoneOf(((i + 6) % count) / count)) || !['hall', 'deck'].includes(zoneOf(((i + count - 6) % count) / count))) continue;
      const { position, right } = samples[i];
      const [x, z] = [position.x + right.x * side * room.edgeAt(side, i), position.z + right.z * side * room.edgeAt(side, i)];
      assert.ok(items.some((item) => Math.hypot(item.x - x, item.z - z) < 2.3), `reuna ${i}, puoli ${side}`);
    }
  }
});

test('rampin aukko on katolla radan ulkopuolella, ja lattian korkeus on sama kuin radalla', () => {
  const floorAt = createFloor(track);
  samples.forEach(({ position: { x, y, z } }, i) => {
    if (zoneOf(i / count) === 'deck') assert.ok(!plan.inSlot(x, z, 8) || x > SLOT.right - 20, `${i}`);
    if (!inHall({ x, y, z })) assert.ok(Math.abs(floorAt(x, z) - y) < 0.12, `${i}: ${floorAt(x, z)} ja ${y}`);
  });
});

for (const { id, name } of CARS) {
  test(`${name}: osumat joka reunaan, eikä auto mene seinän läpi, putoa tai hyppää kerrokselta toiselle`, () => {
    for (let i = 5; i < count; i += 23) {
      for (const side of [-1, 1]) {
        const barriers = createBarriers(samples, room);
        const car = place(i, side * 3, -side * 0.75, 24, handlingOf(id));
        let index = i;
        for (let n = 0; n < 100; n++) {
          updateVehicle(car, { throttle: 1, brake: 0, handbrake: 0, steer: 0 }, DT, barriers);
          index = nearestSample(samples, car.x, car.z, index, 8);
          assert.ok(edgeGap(samples, car, index, room) > -0.45, `reunan yli kohdassa ${i}`);
          assert.ok(Math.abs(car.y - samples[index].position.y) < 0.2, `korkeus ${car.y} kohdassa ${index}`);
        }
      }
    }
  });
}

test('kevyt hipaisu ei katkaise ketjua, mutta kunnon osuma katkaisee sen joka osuudella', () => {
  for (const share of [0.05, 0.4, 0.7, 0.92]) {
    for (const side of [-1, 1]) {
      const hit = (turn, speed) => {
        const barriers = createBarriers(samples, room);
        const car = place(at(share), side * (room.edgeAt(side, at(share)) - 2.2), -side * turn, speed);
        let worst = 0;
        for (let n = 0; n < 50; n++) {
          updateVehicle(car, { throttle: 0.3, brake: 0, handbrake: 0, steer: 0 }, DT, barriers);
          worst = Math.max(worst, car.impact);
        }
        return worst;
      };
      assert.ok(hit(0.07, 14) < CRASH, `hipaisu ${share}`);
      assert.ok(hit(0.9, 20) > CRASH, `osuma ${share}`);
    }
  }
});

test('rampeilla voi peruuttaa, ja auto seuraa lattiaa', () => {
  for (const [from, to] of Object.values(RAMPS)) {
    for (const share of [0.3, 0.55, 0.85]) {
      const start = at(from + (to - from) * share);
      const barriers = createBarriers(samples, room);
      const car = place(start);
      let index = start;
      for (let n = 0; n < 240; n++) {
        updateVehicle(car, { throttle: 0, brake: 1, handbrake: 0, steer: 0 }, DT, barriers);
        index = nearestSample(samples, car.x, car.z, index, 8);
        assert.ok(Math.abs(car.y - samples[index].position.y) < 0.15, `${car.y} ja ${samples[index].position.y}`);
      }
      assert.ok(((start - index + count) % count) * 1.2 > 4, `peruutti ${(start - index) * 1.2} m`);
    }
  }
});

test('kamera pysyy hallissa palkkien alla eikä jää kaiteiden sisään', () => {
  for (let i = 0; i < count; i += 9) {
    for (const [side, turn] of [[-1, 0.9], [1, 0.9], [1, -0.9], [-1, -0.9]]) {
      const barriers = createBarriers(samples, room);
      const car = place(i, side * (room.edgeAt(side, i) - 2.4), turn, 12);
      barriers.collide(car, 0);
      const chase = createChaseCamera();
      chase.snap(car);
      for (let n = 0; n < 40; n++) chase.update(car, DT, barriers);
      const { x, y, z } = chase.camera.position;
      if (inHall({ x, y, z }) && zoneOf(i / count) === 'hall') assert.ok(y < BEAMS.across - 0.4 && y > 0.8, `korkeus ${y}`);
      let index = i;
      for (let n = 0; n < 4; n++) index = nearestSample(samples, x, z, index, 14);
      const { position, right } = samples[index];
      const across = (x - position.x) * right.x + (z - position.z) * right.z;
      assert.ok(Math.abs(across) < room.edgeAt(Math.sign(across) || 1, index) + 0.1, `kamera reunan takana kohdassa ${i}`);
    }
  }
  assert.ok(BEAMS.across < CEILING && CEILING < DECK);
});

test('parhaimmatkin pisteet mahtuvat tulostaulun rajaan, ja kierros päättyy maaliin', () => {
  assert.ok(length * 15 * (5 + 1 + 1.5) < 250000);
  const race = createRace(track);
  for (let n = 1; n < count + 40 && !race.finished; n++) race.update(place(n % count, 0, 0, 20), DT);
  assert.ok(race.finished);
});

test('valokartat: hallin putket eivät valaise kattoa, eikä aurinko paista halliin betonin läpi', () => {
  const { sun } = atTime(level, DAY).theme;
  const read = ({ left, top, texel, width, parts }, x, z) => parts.map((part) => part[Math.floor((z - top) / texel) * width + Math.floor((x - left) / texel)]);
  const [night, day] = [bakeParking(track, plan), bakeParking(track, plan, { sun: sun.from, lit: false })];
  for (const { hall } of [night, day]) {
    for (const { x, z, warm } of plan.tubes) assert.ok(read(hall, x, z)[warm ? 1 : 0] > 1, `putki ${x}, ${z} palaa`);
  }
  for (const { x, z } of plan.tubes.filter((tube) => tube.x < BUILDING.hall - 12)) assert.equal(read(night.deck, x, z)[0], 0);
  assert.ok(day.deck.parts[1].every((value, i) => value === 0 || day.deck.parts[0][i] >= 0 && value < 20));
  // Aurinko yltää hallissa vain muutaman metrin päähän aukoista, ja katolla paistaa kaikkialla.
  let [sunny, deep] = [0, 0];
  day.hall.parts[2].forEach((value, i) => {
    if (value < 0.3) return;
    const [x, z] = [LAYERS.hall.left + (i % day.hall.width) * LAYERS.hall.texel, LAYERS.hall.top + Math.floor(i / day.hall.width) * LAYERS.hall.texel];
    sunny++;
    if (x > BUILDING.left + 9 && z < BUILDING.bottom - 9) deep++;
  });
  assert.ok(sunny > 200 && deep === 0, `${sunny} ja ${deep}`);
  assert.equal(read(day.deck, 160, 60)[2], 1);
  assert.ok(read(day.hall, -60, 0)[3] < 0.1 && read(day.hall, -156, 0)[3] > 0.3);
});

test('yö ja päivä ovat saman radan muunnelmia, ja ennätys on yhteinen', () => {
  const day = atTime(level, DAY);
  assert.ok(day.theme.sun && !level.theme.sun);
  assert.deepEqual([day.points, day.heights, day.id], [level.points, level.heights, level.id]);
  assert.deepEqual(planParking(track, createRandom(23)).cars, plan.cars);
});

test('kaupungin tornit ovat talon ympärillä joka suunnalla, eivät päällä', () => {
  const towers = planTowers(createRandom(61));
  assert.ok(towers.length > 150);
  const middle = { x: 47, z: -2 };
  const ways = new Set(towers.map(({ x, z }) => Math.floor(((Math.atan2(z - middle.z, x - middle.x) + Math.PI) / (Math.PI * 2)) * 7.999)));
  assert.equal(ways.size, 8);
  for (const { x, z, width, length: deep } of towers) {
    assert.ok(x + width / 2 < BUILDING.left - 8 || x - width / 2 > BUILDING.right + 8 || z + deep / 2 < BUILDING.top - 8 || z - deep / 2 > BUILDING.bottom + 8, `${x}, ${z}`);
    // Kaartuva ramppi on talon pohjoispuolella.
    assert.ok(!(Math.abs(x) < 36 + width / 2 && z > -128 - deep / 2 && z < BUILDING.top), `rampilla ${x}, ${z}`);
  }
});
