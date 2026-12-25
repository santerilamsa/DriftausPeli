import { edgeGap, nearestSample } from './barriers.js';
import { ROAD_ROOM } from './room.js';

export const SCORING = 3; // laskutavan versio: kasvata, kun samasta ajosta saa eri pisteet, niin vanhat ennätykset nollautuvat
export const TIMING = 1001; // aika-ajon ennätysten versio: eri luku kuin SCORINGissa, joten ajat ja pisteet eivät sekoitu
export const FINISH_SAMPLE = 10; // lähtö- ja maaliviiva on hieman auton lähtöpaikan edessä
const MIN_ANGLE = 0.22; // pienempi luisukulma ei ole vielä driftiä
const MAX_ANGLE = 1; // pyörähdyksestä ei saa enempää pisteitä
const MIN_SPEED = 5;
const POINTS_PER_METRE = 15; // luisukulman radiaania kohti
/** Kunnon osuma (m/s kohtisuoraan reunaa vasten) katkaisee ketjun joka kentässä, kevyempi hipaisu ei. */
export const CRASH = 4;
const BEHIND = 3; // näytepistettä; auton pitää olla näin lähellä pisintä matkaansa, jotta se etenee

/** Ketju on peräkkäisiä driftejä. Sen kerroin alkaa ykkösestä ja kasvaa, kun drifti jatkuu tai vaihtaa suuntaa. */
export const CHAIN = {
  most: 5,
  step: 0.5, // jokaisesta driftatusta pätkästä
  metres: 80, // pätkän pituus
  turn: 0.5, // suunnanvaihdosta
  leg: 20, // m; suunnanvaihtoon tarvitaan näin pitkä drifti kumpaankin suuntaan, joten nykiminen ei riitä
  pause: 1.5, // s; pidempi tauko päättää ketjun ja pisteet varmistuvat
};
// Bonukset lisätään kertoimeen, mutta ne eivät kuulu ketjuun: törmäys ei vie niitä.
export const BONUS = {
  speed: [{ from: 26, add: 0.5 }, { from: 30, add: 1 }], // m/s
  wall: { gap: 2.5, add: 1.5 }, // auton lähimmän kulman etäisyys radan reunasta (m)
};
// Alkanut bonus kestää hieman rajan yli, jottei se välky.
const SPEED_SLACK = 1;
const WALL_SLACK = 0.4;
const TOUCH_GAP = 0.05; // m
const TOUCH = 0.3; // m/s
const TOUCH_PAUSE = 1; // s; reunaan osunut auto ei saa seinäbonusta heti uudelleen

const noBonus = () => ({ speed: 0, wall: 0 });
const noPoints = () => ({ chain: 0, ...noBonus() });

/** Hyppyjen pisteet ajoneuvoille, jotka lentävät (rides.js). Puhdas alastulo kasvattaa myös ketjun kerrointa. */
export const JUMP = {
  shortest: 0.35, // s; lyhyempi ilmalento on vain töyssy
  metre: 10,
  second: 100,
  clean: 1.25,
  turn: 0.5,
};

/** Putken pisteet surffilaudalle: matkasta, ei ajasta, joten putkessa jarruttaminen ei kerrytä niitä. */
export const TUBE = { least: 0.5, metre: 16 };

/**
 * Surffin temput (surfTricks.js): pyörähdys puolikkaita kierroksia kohti, ote sekunnilta ja käännös koon mukaan. Uusi
 * temppu kasvattaa ketjun kerrointa, ja saman toisto samassa ketjussa on joka kerta vähemmän arvoinen.
 */
export const TRICK = { flip: 480, half: 160, more: 60, grab: 260, longest: 1.2, cut: 70, again: 0.6, least: 0.2, fresh: 1 };

/** Yhden kierroksen pisteet ja matka maaliin. jumps: hypyistäkin saa pisteitä, eikä radalla ole seiniä. tubes: aallon putki tuo pisteitä. slip: pienin luisukulma, josta saa pisteitä. timed: vain aika ratkaisee, eikä pisteitä lasketa. */
export function createRace({ samples, length, room = ROAD_ROOM }, { jumps = false, tubes = false, timed = false, slip = MIN_ANGLE } = {}) {
  const count = samples.length;
  const spacing = length / count;
  let index = 0;
  let travelled = 0; // näytepisteitä lähdöstä, myös taaksepäin
  let furthest = 0;
  let pause = 0;
  let sinceTouch = Infinity;
  let lastImpact = 0;
  // Käynnissä oleva ketju
  let pending; // kertoimen ja bonusten tuomat pisteet
  let metres; // driftattu matka
  let turns; // suunnanvaihdot
  let way; // luisun suunta, -1 tai 1
  let leg; // samaan suuntaan driftattu matka
  let settled; // viimeisin suunta, johon on driftattu riittävän pitkään
  let cuts = 0; // valmiit käännökset edellisessä kuvassa
  let shown; // tämän ketjun temput
  let flights = 0; // ajoneuvon lentojen määrä edellisessä kuvassa

  const race = {
    timed,
    score: 0, // varmistetut pisteet
    drift: 0, // käynnissä olevan ketjun pisteet
    bestDrift: 0,
    rate: 0, // luisukulma 0…1 suurimmasta pisteitä antavasta; 0 kun auto ei ole driftissä
    bonus: noBonus(), // mitä kukin bonus lisää kertoimeen juuri nyt
    multiplier: 1, // ketjun kerroin ilman bonuksia
    earned: noPoints(), // varmistetut pisteet, jotka kerroin ja kukin bonus toivat
    lost: 0, // törmäyksissä menetetyt pisteet yhteensä
    covered: false, // aallon putkessa
    jump: null, // viimeisin pisteitä antanut hyppy: { points, clean, count, name }
    time: 0,
    remaining: count * spacing,
    finished: false,

    update(vehicle, dt) {
      if (race.finished) return;
      race.time += dt;
      const next = nearestSample(samples, vehicle.x, vehicle.z, index, 8);
      travelled += ((next - index + count * 1.5) % count) - count / 2;
      index = next;

      // Pisteitä ja kerrointa saa vain uudesta matkasta eteenpäin, joten paikallaan pyöriminen ei kerrytä niitä.
      const advance = Math.max(travelled - furthest, 0) * spacing;
      furthest = Math.max(furthest, travelled);
      race.remaining = Math.max(count + FINISH_SAMPLE - furthest, 0) * spacing;
      if (timed) {
        race.finished = race.remaining === 0;
        return;
      }

      const angle = Math.min(Math.abs(vehicle.driftAngle), MAX_ANGLE);
      const speed = Math.hypot(vehicle.speed, vehicle.sideSpeed);
      const flying = jumps && vehicle.air > 0;
      const drifting = !flying && angle > slip && speed > MIN_SPEED && travelled >= furthest - BEHIND;
      race.rate = drifting ? angle / MAX_ANGLE : 0;
      if (!flying) pause = drifting && advance > 0 ? 0 : pause + dt; // ketju odottaa ilmalennon ajan
      updateBonus(vehicle, speed, drifting, dt);
      if (vehicle.speed <= 0) leg = settled = 0; // pyörähdys ei ole suunnanvaihto
      if (drifting) {
        grow(Math.sign(vehicle.driftAngle), advance);
        const base = advance * angle * POINTS_PER_METRE;
        const { speed: fast, wall } = race.bonus;
        race.drift += base * (race.multiplier + fast + wall);
        pending.chain += base * (race.multiplier - 1);
        pending.speed += base * fast;
        pending.wall += base * wall;
      }

      race.covered = tubes && !flying && vehicle.tube > TUBE.least;
      if (race.covered) ride(advance, drifting);

      if (jumps && vehicle.flights > flights) {
        flights = vehicle.flights;
        if (travelled >= furthest - BEHIND) land(vehicle.flight);
      }

      if (vehicle.cuts > cuts) {
        cuts = vehicle.cuts;
        if (travelled >= furthest - BEHIND) trick(vehicle.cut.name, vehicle.cut.size * TRICK.cut, true);
      }

      // Sama osuma näkyy monessa kuvassa, mutta se lasketaan vain kerran.
      if (vehicle.impact > CRASH && vehicle.impact > lastImpact) {
        race.lost += pending.chain;
        race.drift -= pending.chain;
        pending.chain = 0;
        bank();
      }
      lastImpact = vehicle.impact;
      race.finished = race.remaining === 0;
      if (race.finished || pause > CHAIN.pause) bank();
    },
  };

  function grow(side, advance) {
    if (side !== way) leg = 0;
    way = side;
    leg += advance;
    metres += advance;
    if (leg >= CHAIN.leg && way !== settled) {
      if (settled) turns++;
      settled = way;
    }
    updateMultiplier();
  }

  function updateMultiplier() {
    race.multiplier = Math.min(1 + Math.floor(metres / CHAIN.metres) * CHAIN.step + turns * CHAIN.turn, CHAIN.most);
  }

  /** Hyppy kuuluu samaan ketjuun luisujen kanssa. Huonosta alastulosta ei saa pisteitä, ja sen osuma katkaisee ketjun. */
  function land({ time, length: reach, clean, rough, name, half = 0, grab = 0, flips = 0 }) {
    if (time < JUMP.shortest || rough) return;
    const base = (reach * JUMP.metre + time * JUMP.second) * (clean ? JUMP.clean : 1);
    if (name) {
      const extra = (flips * flips * TRICK.flip + half * TRICK.half + Math.max(half - 1, 0) * half * TRICK.more + Math.min(grab, TRICK.longest) * TRICK.grab) * (clean ? JUMP.clean : 1);
      trick(name, base * 0.5 + extra, clean);
      return;
    }
    race.drift += base * race.multiplier;
    pending.chain += base * (race.multiplier - 1);
    race.jump = { points: Math.round(base * race.multiplier), clean, count: (race.jump?.count ?? 0) + 1 };
    pause = 0;
    if (!clean) return;
    turns += JUMP.turn / CHAIN.turn;
    updateMultiplier();
  }

  /** Nimetty temppu: näkyy pistelaskurissa ja jatkaa ketjua. */
  function trick(name, worth, clean) {
    const times = shown.get(name) ?? 0;
    shown.set(name, times + 1);
    const points = worth * Math.max(TRICK.again ** times, TRICK.least) * race.multiplier;
    race.drift += points;
    pending.chain += points * (1 - 1 / race.multiplier);
    race.jump = { points: Math.round(points), clean, count: (race.jump?.count ?? 0) + 1, name };
    pause = 0;
    if (times) return;
    turns += TRICK.fresh * JUMP.turn / CHAIN.turn;
    updateMultiplier();
  }

  /** Putki jatkaa ketjua samoin kuin luisu. */
  function ride(advance, drifting) {
    if (advance > 0) pause = 0;
    if (!drifting) {
      metres += advance;
      updateMultiplier();
    }
    race.drift += advance * TUBE.metre * race.multiplier;
    pending.chain += advance * TUBE.metre * (race.multiplier - 1);
  }

  function updateBonus(vehicle, speed, drifting, dt) {
    const { bonus } = race;
    const { speed: speeds, wall } = BONUS;
    const fast = bonus.speed;
    bonus.speed = 0;
    if (drifting) {
      for (const { from, add } of speeds) if (speed >= from - (fast >= add ? SPEED_SLACK : 0)) bonus.speed = add;
    }

    const gap = edgeGap(samples, vehicle, index, room);
    sinceTouch = gap < TOUCH_GAP || vehicle.impact > TOUCH ? 0 : sinceTouch + dt;
    const near = gap < wall.gap + (bonus.wall ? WALL_SLACK : 0);
    bonus.wall = !jumps && drifting && near && sinceTouch > TOUCH_PAUSE ? wall.add : 0;
  }

  /** Laskee ketjun pisteet talteen ja aloittaa uuden. */
  function bank() {
    const points = Math.round(race.drift);
    race.score += points;
    race.bestDrift = Math.max(race.bestDrift, points);
    for (const kind in pending) race.earned[kind] += pending[kind];
    startChain();
  }

  function startChain() {
    pending = noPoints();
    shown = new Map();
    metres = turns = way = leg = settled = 0;
    race.drift = 0;
    race.multiplier = 1;
  }
  startChain();
  return race;
}
