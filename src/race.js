import { edgeGap, nearestSample } from './barriers.js';
import { ROAD_ROOM } from './room.js';

export const SCORING = 2; // laskutavan versio: kasvata, kun samasta ajosta saa eri pisteet, niin vanhat ennätykset nollautuvat
export const FINISH_SAMPLE = 10; // lähtö- ja maaliviiva on hieman auton lähtöpaikan edessä
const MIN_ANGLE = 0.22; // pienempi luisukulma ei ole vielä driftiä
const MAX_ANGLE = 1; // pyörähdyksestä ei saa enempää pisteitä
const MIN_SPEED = 5;
const POINTS_PER_METRE = 15; // luisukulman radiaania kohti
const DRIFT_PAUSE = 0.6; // näin pitkä tauko päättää driftin, suunnanvaihto mutkasta toiseen ei
const CRASH = 2; // m/s; kovempi osuma reunaan vie käynnissä olevan driftin pisteet
const BEHIND = 3; // näytepistettä; auton pitää olla näin lähellä pisintä matkaansa, jotta se etenee

// Bonukset lasketaan yhteen kertoimeksi: x1 + pitkä drifti + vauhti + seinä.
export const BONUS = {
  long: { step: 0.5, metres: 40, most: 3 }, // jokaisesta 40 metrin pätkästä samaa driftiä
  speed: [{ from: 26, add: 0.5 }, { from: 30, add: 1 }], // m/s
  wall: { gap: 2.5, add: 1.5 }, // auton lähimmän kulman etäisyys radan reunasta (m)
};
// Alkanut bonus kestää hieman rajan yli, jottei se välky.
const SPEED_SLACK = 1;
const WALL_SLACK = 0.4;
const TOUCH_GAP = 0.05; // m
const TOUCH = 0.3; // m/s
const TOUCH_PAUSE = 1; // s; reunaan osunut auto ei saa seinäbonusta heti uudelleen

const noPoints = () => ({ long: 0, speed: 0, wall: 0 });

/** Yhden kierroksen pisteet ja matka maaliin. */
export function createRace({ samples, length, room = ROAD_ROOM }) {
  const count = samples.length;
  const spacing = length / count;
  let index = 0;
  let travelled = 0; // näytepisteitä lähdöstä, myös taaksepäin
  let furthest = 0;
  let pause = 0;
  let metres = 0; // käynnissä olevan driftin pituus
  let sinceTouch = Infinity;
  let pending = noPoints(); // käynnissä olevan driftin bonuspisteet

  const race = {
    score: 0, // varmistetut pisteet
    drift: 0, // käynnissä olevan driftin pisteet
    bestDrift: 0,
    rate: 0, // luisukulma 0…1 suurimmasta pisteitä antavasta; 0 kun auto ei ole driftissä
    bonus: noPoints(), // mitä kukin bonus lisää kertoimeen juuri nyt
    multiplier: 1,
    earned: noPoints(), // varmistetut pisteet, jotka kukin bonus toi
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
      const speed = Math.hypot(vehicle.speed, vehicle.sideSpeed);
      const drifting = angle > MIN_ANGLE && speed > MIN_SPEED && travelled >= furthest - BEHIND;
      race.rate = drifting ? angle / MAX_ANGLE : 0;
      pause = drifting ? 0 : pause + dt;
      updateBonus(vehicle, speed, drifting, dt);
      if (drifting) {
        const base = advance * angle * POINTS_PER_METRE;
        race.drift += base * race.multiplier;
        for (const kind in pending) pending[kind] += base * race.bonus[kind];
        metres += advance;
      }

      if (vehicle.impact > CRASH) {
        race.lost += race.drift;
        endDrift();
      }
      race.finished = race.remaining === 0;
      if (race.finished || pause > DRIFT_PAUSE) {
        race.score += Math.round(race.drift);
        race.bestDrift = Math.max(race.bestDrift, Math.round(race.drift));
        for (const kind in pending) race.earned[kind] += pending[kind];
        endDrift();
      }
    },
  };

  function updateBonus(vehicle, speed, drifting, dt) {
    const { bonus } = race;
    const { long, speed: speeds, wall } = BONUS;
    bonus.long = Math.min(Math.floor(metres / long.metres) * long.step, long.most);

    const fast = bonus.speed;
    bonus.speed = 0;
    if (drifting) {
      for (const { from, add } of speeds) if (speed >= from - (fast >= add ? SPEED_SLACK : 0)) bonus.speed = add;
    }

    const gap = edgeGap(samples, vehicle, index, room);
    sinceTouch = gap < TOUCH_GAP || vehicle.impact > TOUCH ? 0 : sinceTouch + dt;
    const near = gap < wall.gap + (bonus.wall ? WALL_SLACK : 0);
    bonus.wall = drifting && near && sinceTouch > TOUCH_PAUSE ? wall.add : 0;
    race.multiplier = 1 + bonus.long + bonus.speed + bonus.wall;
  }

  function endDrift() {
    race.drift = 0;
    metres = 0;
    pending = noPoints();
    Object.assign(race.bonus, noPoints());
    race.multiplier = 1;
  }
  return race;
}
