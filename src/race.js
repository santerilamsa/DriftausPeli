import { nearestSample } from './barriers.js';

export const FINISH_SAMPLE = 10; // lähtö- ja maaliviiva on hieman auton lähtöpaikan edessä
const MIN_ANGLE = 0.22; // pienempi luisukulma ei ole vielä driftiä
const MAX_ANGLE = 1; // pyörähdyksestä ei saa enempää pisteitä
const MIN_SPEED = 5;
const POINTS_PER_METRE = 15; // luisukulman radiaania kohti
const DRIFT_PAUSE = 0.6; // näin pitkä tauko päättää driftin, suunnanvaihto mutkasta toiseen ei
const CRASH = 2; // m/s; kovempi osuma reunaan vie käynnissä olevan driftin pisteet

/** Yhden kierroksen pisteet ja matka maaliin. */
export function createRace({ samples, length }) {
  const count = samples.length;
  const spacing = length / count;
  let index = 0;
  let travelled = 0; // näytepisteitä lähdöstä, myös taaksepäin
  let furthest = 0;
  let pause = 0;

  const race = {
    score: 0, // varmistetut pisteet
    drift: 0, // käynnissä olevan driftin pisteet
    bestDrift: 0,
    rate: 0, // pisteiden kertymä metriä kohti, 0…1 suurimmasta; 0 kun auto ei ole driftissä
    lost: 0, // törmäyksissä menetetyt pisteet yhteensä
    time: 0,
    remaining: count * spacing,
    finished: false,

    update(vehicle, dt) {
      if (race.finished) return;
      race.time += dt;
      const next = nearestSample(samples, vehicle.x, vehicle.z, index, 8);
      travelled += ((next - index + count * 1.5) % count) - count / 2;
      index = next;

      // Pisteitä saa vain uudesta matkasta eteenpäin, joten paikallaan pyöriminen ei kerrytä niitä.
      const advance = Math.max(travelled - furthest, 0) * spacing;
      furthest = Math.max(furthest, travelled);
      race.remaining = Math.max(count + FINISH_SAMPLE - furthest, 0) * spacing;

      const angle = Math.min(Math.abs(vehicle.driftAngle), MAX_ANGLE);
      const drifting = angle > MIN_ANGLE && Math.hypot(vehicle.speed, vehicle.sideSpeed) > MIN_SPEED;
      race.rate = drifting ? angle / MAX_ANGLE : 0;
      pause = drifting ? 0 : pause + dt;
      if (drifting) race.drift += advance * angle * POINTS_PER_METRE;

      if (vehicle.impact > CRASH) {
        race.lost += race.drift;
        race.drift = 0;
      }
      race.finished = race.remaining === 0;
      if (race.finished || pause > DRIFT_PAUSE) {
        race.score += Math.round(race.drift);
        race.bestDrift = Math.max(race.bestDrift, Math.round(race.drift));
        race.drift = 0;
      }
    },
  };
  return race;
}
