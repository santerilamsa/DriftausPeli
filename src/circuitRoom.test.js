import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers, nearestSample } from './barriers.js';
import { CARS, handlingOf } from './cars.js';
import { LEVELS } from './levels.js';
import { recordKey } from './records.js';
import { EDGE_OFFSET, ROAD_WIDTH } from './road.js';
import { ROAD_ROOM } from './room.js';
import { trackOf } from './track.js';
import { findTurns } from './turns.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const circuit = LEVELS.find(({ id }) => id === 'kilparata');
const track = trackOf(circuit);
const { samples, room } = track;
const count = samples.length;
const at = (i) => samples[((i % count) + count) % count];
const speedOf = (car) => Math.hypot(car.speed, car.sideSpeed);
const lateralOf = (car, i) => {
  const { position, right } = samples[i];
  return (car.x - position.x) * right.x + (car.z - position.z) * right.z;
};
const angleTo = (car, target) => {
  const wanted = Math.atan2(car.x - target.x, car.z - target.z) - (car.heading + car.driftAngle);
  return Math.atan2(Math.sin(wanted), Math.cos(wanted));
};
/** Auto kohdassa i sivusiirtymällä lateral, suunta radasta kääntyneenä oikealle kulman out verran. */
const carAt = (i, lateral, out, speed, id = 'viima') => {
  const { position, right, tangent } = at(i);
  const car = createVehicle({
    x: position.x + right.x * lateral, z: position.z + right.z * lateral, heading: Math.atan2(-tangent.x, -tangent.z) - out,
  }, handlingOf(id));
  car.speed = speed;
  return car;
};

test('muiden kenttien rata, reunat ja ennätykset ovat ennallaan', () => {
  const others = LEVELS.filter((level) => level !== circuit && !level.heights && !level.ice && !level.airport && !level.ride);
  assert.deepEqual(others.map(recordKey), ['metsatie.p3.1o293ee', 'talvitie.p3.3vnjof', 'satama.p3.1c7b0ku', 'kaupunki.p3.cp24ec']);
  for (const level of others) assert.equal(trackOf(level).room, ROAD_ROOM);
  assert.deepEqual([ROAD_WIDTH, EDGE_OFFSET, ROAD_ROOM.half, ROAD_ROOM.edgeAt(1, 0), ROAD_ROOM.wallNormal], [12, 10.4, 6, 10.4, null]);
  const verge = (distance) => ROAD_ROOM.groundAt(1, 0, distance);
  assert.deepEqual([6.3, 7.6, 8.9, 10].map((distance) => Number(verge(distance).depth.toFixed(6))), [0, 0.5, 1, 1]);
  assert.deepEqual([verge(9).drag, verge(9).speedDrag], [3, 0.35]);
});

test('Kilparadan uusi muoto aloittaa ennätykset alusta', () => {
  assert.equal(circuit.id, 'kilparata');
  assert.notEqual(recordKey(circuit), 'kilparata.p3.ok1gm');
});

test('rata on leveämpi kuin tie, ja mutkissa on erilaisia turva-alueita', () => {
  assert.ok(room.half * 2 >= ROAD_WIDTH + 3);
  const widest = room.corners.map(({ first, last, way }) => Math.max(...Array.from({ length: last - first + 1 }, (_, n) => room.edgeAt(-way, first + n))));
  widest.forEach((edge, n) => assert.ok(edge > room.half + 9.5, `mutka ${n + 1}: ${edge.toFixed(1)} m`));
  assert.ok(new Set(room.runoffs.map(({ ground }) => ground)).size === 2);
  for (const side of [-1, 1]) for (let i = 0; i < count; i++) assert.ok(room.edgeAt(side, i) > room.half + 4);
});

test('mutkarytmi: pääsuora, S-mutkat, hiusneula ja pitkä kaarre', () => {
  const { turns, longestStraight } = findTurns(track);
  const degrees = turns.map(({ angle }) => (angle * 180) / Math.PI);
  assert.ok(longestStraight > 300 && longestStraight < 420, `${longestStraight}`);
  assert.ok(degrees.some((angle) => angle > 160));
  assert.ok(room.corners.some(({ first, last }) => (last - first) * 1.2 > 200), 'pitkä kaarre');
  // Neljä ensimmäistä mutkaa vaihtavat suuntaa joka kerta.
  assert.deepEqual(room.corners.slice(0, 4).map(({ way }) => way), [-1, 1, -1, 1]);
});

test('kahden rataosuuden turva-alueet eivät mene päällekkäin, eikä muuri taitu mutkan sisäpuolella', () => {
  for (let i = 0; i < count; i += 3) {
    for (const side of [-1, 1]) {
      const { position, right } = samples[i];
      const [x, z] = [position.x + right.x * side * room.edgeAt(side, i), position.z + right.z * side * room.edgeAt(side, i)];
      for (let j = 0; j < count; j += 3) {
        if (Math.min(Math.abs(i - j), count - Math.abs(i - j)) < 60) continue;
        const other = samples[j];
        const across = (x - other.position.x) * other.right.x + (z - other.position.z) * other.right.z;
        const gap = Math.hypot(x - other.position.x, z - other.position.z);
        assert.ok(gap > room.edgeAt(across < 0 ? -1 : 1, j) + 3, `kohdat ${i} ja ${j}`);
      }
    }
  }
  for (const { first, last, way, radius } of room.corners) {
    for (let i = first; i <= last; i++) assert.ok(room.edgeAt(way, i) < radius - 4);
  }
});

test('jokaisen mutkan turva-alueelta pääsee omin voimin takaisin radalle kaikilla autoilla', () => {
  for (const { id } of CARS) {
    room.corners.forEach(({ first, last, way }, n) => {
      const start = Math.round((first + last) / 2);
      // Auto seisoo turva-alueen ulkolaidalla keula ulospäin.
      const car = carAt(start, -way * (room.edgeAt(-way, start) - 3.5), -way * 0.5, 0, id);
      const barriers = createBarriers(samples, room);
      let index = start;
      let time = 0;
      while (time < 9) {
        index = nearestSample(samples, car.x, car.z, index, 10);
        if (Math.abs(lateralOf(car, index)) < room.half - 1) break;
        const error = angleTo(car, at(index + 16).position);
        updateVehicle(car, { throttle: speedOf(car) < 13 ? 1 : 0, brake: 0, steer: Math.max(-1, Math.min(1, error * 3)), handbrake: 0 }, 1 / 60, barriers);
        time += 1 / 60;
      }
      assert.ok(time < 9, `${id}, mutka ${n + 1}: autoa ei saa takaisin radalle`);
    });
  }
});

test('sora hidastaa selvästi, asfaltti ei juuri', () => {
  const loss = (ground) => {
    const n = room.runoffs.findIndex((runoff) => runoff.ground === ground && runoff.room > 15);
    const { first, last, way } = room.corners[n];
    const start = Math.round((first + last) / 2);
    const car = carAt(start, -way * (room.half + 4), 0, 20);
    updateVehicle(car, { throttle: 0, brake: 0, steer: 0, handbrake: 0 }, 0.4, createBarriers(samples, room));
    return 20 - speedOf(car);
  };
  const [gravel, tarmac] = [loss('gravel'), loss('tarmac')];
  assert.ok(gravel > 3, `sora ${gravel}`);
  assert.ok(tarmac < 1.2, `asfaltti ${tarmac}`);
});

test('auto pysyy muurien sisällä eikä saa törmäyksistä lisää vauhtia', () => {
  for (const { first, last, way } of room.corners) {
    for (const [i, out] of [[first - 6, 0.35], [first + 4, 0.7], [Math.round((first + last) / 2), 1.1], [last + 24, 0.4]]) {
      const car = carAt(i, -way * 5, -way * out, 28);
      const barriers = createBarriers(samples, room);
      let index = ((i % count) + count) % count;
      for (let step = 0; step < 150; step++) {
        const before = speedOf(car) ** 2 + car.handling.yawInertia * car.yawRate ** 2;
        updateVehicle(car, { throttle: 0, brake: 0, steer: 0, handbrake: 0 }, 1 / 60, barriers);
        assert.ok(speedOf(car) ** 2 + car.handling.yawInertia * car.yawRate ** 2 <= before + 1e-9);
        index = nearestSample(samples, car.x, car.z, index, 10);
        const lateral = lateralOf(car, index);
        assert.ok(Math.abs(lateral) < room.edgeAt(lateral < 0 ? -1 : 1, index), `kohta ${index}: ${lateral.toFixed(1)} m`);
      }
    }
  }
});

/** Ajaa kierroksen luisuttaen jokaisen mutkan. Palauttaa mutkat, joissa auto luisui, ja osumat seinään. */
function driftLap(id) {
  const spacing = track.length / count;
  const bend = samples.map((_, i) => {
    const [a, b] = [at(i - 4).tangent, at(i + 4).tangent];
    return -Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z) / (8 * spacing);
  });
  const limits = bend.map((value) => Math.min(Math.sqrt(9 / Math.max(Math.abs(value), 1e-4)), 45));
  for (let i = 2 * count - 1; i >= 0; i--) limits[i % count] = Math.min(limits[i % count], Math.sqrt(limits[(i + 1) % count] ** 2 + 14 * spacing));
  const car = carAt(0, 2.6, 0, 0, id);
  const barriers = createBarriers(samples, room);
  const slid = new Set();
  let [index, travelled, time, kick, hits] = [0, 0, 0, 0, 0];
  while (travelled < count && time < 120) {
    const next = nearestSample(samples, car.x, car.z, index, 10);
    travelled += ((next - index + count * 1.5) % count) - count / 2;
    index = next;
    const speed = speedOf(car);
    let near = 0;
    for (let j = 0; j < 10; j++) near += bend[(index + Math.round((j * speed * 0.12) / spacing)) % count] / 10;
    const error = angleTo(car, at(index + Math.round((4 + speed * 0.6) / spacing)).position);
    const input = { throttle: speed < limits[index] ? 1 : 0, brake: speed > limits[index] + 2 ? 1 : 0, steer: Math.abs(error) > 0.03 ? Math.sign(error) : 0, handbrake: 0 };
    const turn = Math.sign(near);
    const slide = -car.driftAngle * turn;
    if (Math.abs(near) > 0.012 && speed > 10) {
      if (slide < 0.2 && kick <= 0) kick = 0.35;
      if (slide < 0.35 && error * turn > -0.12) Object.assign(input, { steer: turn, throttle: 1, brake: 0, handbrake: kick > 0 && slide < 0.2 ? 1 : 0 });
      else Object.assign(input, { steer: Math.max(-1, Math.min(1, error * 5 + turn * 0.35)), throttle: speed < limits[index] * 1.1 ? 1 : 0.4, brake: speed > limits[index] * 1.25 ? 0.6 : 0 });
    }
    kick = kick < -0.8 ? 0 : kick - 1 / 60;
    updateVehicle(car, input, 1 / 60, barriers);
    if (car.impact > 0.5) hits++;
    const corner = room.corners.findIndex(({ first, last }) => index >= first - 10 && index <= last + 10);
    if (corner >= 0 && Math.abs(car.driftAngle) > 0.35) slid.add(corner);
    time += 1 / 60;
  }
  return { slid: slid.size, hits, time };
}

for (const { id, name } of CARS) {
  test(`${name} mahtuu luisussa jokaiseen Kilparadan mutkaan osumatta seinään`, (context) => {
    const { slid, hits, time } = driftLap(id);
    context.diagnostic(`${time.toFixed(0)} s`);
    assert.equal(slid, room.corners.length);
    assert.equal(hits, 0);
    assert.ok(time > 60 && time < 120);
  });
}
