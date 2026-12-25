import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBarriers, nearestSample } from './barriers.js';
import { CARS, handlingOf } from './cars.js';
import { drivenTrack, everyWay } from './direction.js';
import { LEVELS } from './levels.js';
import { createRace } from './race.js';
import { trackOf } from './track.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const DT = 1 / 60;
const GRIP = 8; // m/s², sivukiihtyvyys, jolla kuljettaja uskaltaa mutkaan
const BRAKING = 7;
const FASTEST = 45;

/** Suurin vauhti joka kohdassa niin, että seuraaviin mutkiin ehtii jarruttaa. */
function speedLimits(samples, spacing) {
  const count = samples.length;
  const limits = samples.map((_, i) => {
    const turn = samples[(i + count - 3) % count].tangent.angleTo(samples[(i + 3) % count].tangent);
    return Math.min(Math.sqrt((GRIP * 6 * spacing) / Math.max(turn, 1e-6)), FASTEST);
  });
  for (let i = 2 * count - 1; i >= 0; i--) {
    const next = limits[(i + 1) % count];
    limits[i % count] = Math.min(limits[i % count], Math.sqrt(next ** 2 + 2 * BRAKING * spacing));
  }
  return limits;
}

/** Testikuljettaja ajaa yhden kierroksen kaasulla, jarrulla ja ohjauksella. */
function driveLap(track, limits, handling) {
  const { samples, length } = track;
  const spacing = length / samples.length;
  const { position, tangent } = samples[0];
  const car = createVehicle({ x: position.x, z: position.z, heading: Math.atan2(-tangent.x, -tangent.z) }, handling);
  const barriers = createBarriers(samples, track.room);
  const race = createRace(track);
  let index = 0;
  let tilt = 0; // suurin kaltevuus kierroksella
  let jolt = 0; // suurin kaltevuuden muutos yhdellä kuvalla
  while (!race.finished && race.time < 180) {
    index = nearestSample(samples, car.x, car.z, index, 10);
    const speed = Math.hypot(car.speed, car.sideSpeed);
    const target = samples[(index + Math.round((4 + speed * 0.75) / spacing)) % samples.length].position;
    const wanted = Math.atan2(car.x - target.x, car.z - target.z) - (car.heading + car.driftAngle);
    const error = Math.atan2(Math.sin(wanted), Math.cos(wanted));
    const { climb } = car;
    updateVehicle(car, {
      throttle: speed < limits[index] ? 1 : 0,
      brake: speed > limits[index] + 2 ? 1 : 0,
      steer: Math.abs(error) > 0.03 ? Math.sign(error) : 0,
      handbrake: 0,
    }, DT, barriers);
    race.update(car, DT);
    jolt = Math.max(jolt, Math.abs(car.climb - climb));
    tilt = Math.max(tilt, Math.abs(car.climb), Math.abs(car.bank), Math.abs(car.y));
  }
  return { finished: race.finished, time: race.time, tilt, jolt };
}

for (const level of everyWay(LEVELS.filter(({ ride }) => !ride))) { // muut ajoneuvot: ride.test.js
  const name = level.reverse ? `${level.name} vastasuuntaan` : level.name;
  const track = drivenTrack(level, trackOf(level));
  const limits = speedLimits(track.samples, track.length / track.samples.length);
  test(`${name}: kierros kestää noin 1–2 minuuttia kaikilla autoilla`, (context) => {
    for (const { id, name: car } of CARS) {
      const { finished, time, tilt, jolt } = driveLap(track, limits, handlingOf(id));
      context.diagnostic(`${name}, ${car}: ${time.toFixed(0)} s`);
      assert.ok(finished, `${car} ei pääse maaliin`);
      assert.ok(time > 57 && time < 120, `${car}: ${time.toFixed(1)} s`);
      // Tasaisella tiellä korkeus ja kaltevuus ovat täsmälleen nollia, joten mäet eivät muuta sen ajettavuutta.
      if (level.heights) assert.ok(tilt > 1 && jolt < 0.01, `${car}: nytkähdys ${jolt}`);
      else assert.equal(tilt, 0);
    }
  });
}
