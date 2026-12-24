import { createBarriers, nearestSample } from './barriers.js';
import { handlingOf } from './cars.js';
import { createDrivetrain, updateDrivetrain } from './drivetrain.js';
import { engineOf } from './engines.js';
import { createRace } from './race.js';
import { createRecorder } from './recording.js';
import { trackOf } from './track.js';
import { createVehicle, updateVehicle } from './vehicle.js';

/** Testien apu: ajaa kentän ympäri driftaten ja palauttaa ajon tallenteen, radan ja pisteet. */
export function recordLap(level, { car = 'viima', dt = 1 / 60, seconds = 200, each = () => {} } = {}) {
  const track = trackOf(level);
  const { samples, length } = track;
  const count = samples.length;
  const spacing = length / count;
  const limits = samples.map((_, i) => {
    const turn = samples[(i + count - 3) % count].tangent.angleTo(samples[(i + 3) % count].tangent);
    return Math.min(Math.sqrt((9 * 6 * spacing) / Math.max(turn, 1e-6)), 42);
  });
  for (let i = 2 * count - 1; i >= 0; i--) limits[i % count] = Math.min(limits[i % count], Math.sqrt(limits[(i + 1) % count] ** 2 + 14 * spacing));

  const { position, right, tangent } = samples[0];
  const start = { x: position.x + right.x * 2.6, y: position.y, z: position.z + right.z * 2.6, heading: Math.atan2(-tangent.x, -tangent.z) };
  const vehicle = createVehicle(start, handlingOf(car, level.grip));
  const engine = createDrivetrain(engineOf(car));
  const barriers = createBarriers(samples, track.room);
  const race = createRace(track);
  const recorder = createRecorder();
  recorder.begin({ level: level.id, car }, vehicle, engine);
  let index = 0;
  while (!race.finished && race.time < seconds) {
    index = nearestSample(samples, vehicle.x, vehicle.z, index, 10);
    const speed = Math.hypot(vehicle.speed, vehicle.sideSpeed);
    const target = samples[(index + Math.round((4 + speed * 0.7) / spacing)) % count].position;
    const wanted = Math.atan2(vehicle.x - target.x, vehicle.z - target.z) - (vehicle.heading + vehicle.driftAngle);
    const error = Math.atan2(Math.sin(wanted), Math.cos(wanted));
    // Mutkassa perä irrotetaan käsijarrulla ja luisu pidetään yllä kaasulla.
    const corner = limits[index] < 26 && speed > 9;
    const sliding = Math.abs(vehicle.driftAngle) > 0.2;
    const input = {
      throttle: speed < limits[index] || (corner && sliding && speed < limits[index] + 2) ? 1 : 0,
      brake: speed > limits[index] + 3 ? 1 : 0,
      steer: Math.min(Math.max(error * (corner ? 14 : 6), -1), 1),
      handbrake: corner && !sliding && Math.abs(error) > 0.06 ? 1 : 0,
    };
    updateVehicle(vehicle, input, dt, barriers);
    updateDrivetrain(engine, vehicle, input, dt);
    race.update(vehicle, dt);
    const braking = input.brake > 0 || input.handbrake > 0;
    recorder.add(vehicle, engine, braking, dt);
    each({ vehicle, engine, braking, time: race.time });
  }
  if (race.finished) recorder.finish();
  return { track, race, recording: recorder.take() };
}
