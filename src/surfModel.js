import { GRAVITY } from './flight.js';
import { createRide, updateRide } from './rideModel.js';
import { createTricks, missedFlip, updateTricks } from './surfTricks.js';
import { velocityOf } from './vehicle.js';

/**
 * Surffilauta yhteisen ajomallin (rideModel.js) päällä. Moottorin tilalla on aalto: mitä jyrkempi seinämä laudan alla on
 * ja mitä lähempänä murtumiskohtaa se on, sitä kovempi työntö. Kaasu pumppaa siihen lisää. Kun ohjausta ei paineta,
 * lauta trimmaa itse seinämää pitkin. Ilmalento kaartuu takaisin aallon seinämälle, koska aalto kulkee koko ajan alla.
 */
const FALL = 1.5; // s; kaatuminen kestää näin kauan, ja viimeinen osa siitä on ylösnousu
const DROWN = 1.1; // s; näin kauan kuohun keskellä pysyy pystyssä
const HIT = 7; // m/s; kaatumisen osuma, joka katkaisee pisteketjun (CRASH tiedostossa race.js)
const SLOWEST = 5.5; // m/s; jarru ei pysäytä lautaa, koska aalto kuljettaa sitä
const HIGHEST = 8.6; // m/s
const POP = [3.4, 0.38, 3.5]; // harjan ponnistus: pohja (m/s), lisä harjan yli vievästä vauhdista ja pienin sellainen vauhti (m/s)
const FASTEST = 17.5; // m/s; tätä kovempi vauhti hiipuu, joten peräkkäiset lennot eivät kiihdytä lautaa loputtomiin
const LAND = 1.6; // m; ilmasta tullaan näin paljon lähtökohtaa alemmas seinämälle

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const smooth = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const turnTo = (error) => Math.atan2(Math.sin(error), Math.cos(error));

/** Laudan lisäkentät. gap, tube ja fall tallennetaan myös uusintaan (recording.js). */
export const createSurf = (place, spec) => Object.assign(createRide(place, spec), {
  handling: { ...spec }, // engine muuttuu aallon mukana
  speed: 6, // lähtö: aalto on jo ottanut laudan kyytiin
  gap: spec.lead.wall, // matka murtumiskohdan edellä (m)
  tube: 0, // 0…1 huulen alla
  fall: 0, // s; kaatumisesta jäljellä
  afloat: false,
  soak: 0, // s; aika kuohun keskellä
  pull: 0, // ilmalennon kiihtyvyys merelle päin (m/s²)
  ...createTricks(),
});

/** Edistää ajomallia. ground on surfGround.js:n vesi. */
export function updateSurf(surf, controls, dt, ground) {
  const { handling: own } = surf;
  const { wave: water } = own;
  const { wave } = ground;
  if (!surf.afloat) { // lähtöpaikka ei tiedä veden korkeutta
    surf.afloat = true;
    surf.y = ground.levelOf(surf);
  }
  const { column, w } = ground.columnOf(surf);
  const { tangent, right } = ground.wayAt(surf);
  const speed = Math.hypot(surf.speed, surf.sideSpeed);
  const steep = Math.max((wave.surface(column, w + 0.25) - wave.surface(column, w - 0.25)) / 0.5, 0);
  const fallen = surf.fall > 0;
  const flying = surf.air > 0;

  // Aallon työntö
  const pocket = 1 - 0.8 * smooth(surf.gap, ...water.far);
  own.engine = water.glide + (water.push - water.glide) * clamp(steep / 1.1, 0, 1.15) * pocket
    + water.carve * Math.abs(controls.steer) * smooth(w, -3, 1) * (1 - smooth(speed, 11, 17));
  const throttle = fallen ? 0.35 : water.trim + (1 - water.trim) * controls.throttle * (1 - controls.brake);

  // Suunta seinämää pitkin, kun ohjaus on vapaa
  const along = Math.atan2(-tangent.x, -tangent.z);
  const free = fallen ? 1 : 1 - smooth(Math.abs(controls.steer), 0.05, 0.6);
  const [low, high] = [0.10 * column.wide, 0.70 * column.wide];
  const hold = 0.42 * smooth(low - w, 0, 2.5) - 0.42 * smooth(w - high, 0, 1.6) - 0.5 * smooth(w - column.wide, -0.4, 1.2);
  const error = turnTo(along - hold - surf.heading - surf.driftAngle);
  // Seinämän yläreunassa lauta kääntyy alas, ja selin rantaan ei voi jäädä: aalto kääntää keulan.
  // Vauhdilla suoraan harjalle ohjaava pelaaja pääsee sen yli ilmaan.
  const going = velocityOf(surf);
  const outward = going.x * right.x + going.z * right.z; // vauhti merelle päin (m/s)
  const climbing = smooth(-controls.steer, 0.3, 0.8) * smooth(outward, 2, 4);
  const behind = smooth(w, column.wide + 0.6, column.wide + 1.8); // harjan takana lauta hakeutuu aina takaisin seinämälle
  const over = flying ? 0 : smooth(w, column.wide - 0.5 + 0.9 * climbing, column.wide + 1 + 0.9 * climbing) + smooth(-w, 0.2, 2.2) + smooth(Math.abs(turnTo(along - surf.heading - surf.driftAngle)), 1.05, 1.55);
  const steer = clamp(controls.steer * (1 - Math.min(over, 1)) * (fallen ? 0 : 1) + clamp(error * 2.4, -0.8, 0.8) * Math.min(free + over, 1), -1, 1);

  // Harja on pyöreä, joten lauta ei irtoa siitä itsestään: ylös ohjaava surffaaja ponnistaa huulelta ilmaan.
  if (!flying && !fallen && climbing > 0.5 && w > 0.86 * column.wide && surf.tube < 0.3) {
    if (outward > POP[2]) surf.rise = Math.max(surf.rise, POP[0] + POP[1] * outward);
  }

  if (!flying) surf.heading += 2.6 * behind * dt; // reunan ohjaus (rideGround.js) kääntäisi vain aallon suuntaiseksi
  const { flights } = surf;
  updateRide(surf, {
    throttle,
    brake: (fallen || flying ? 0 : controls.brake) * smooth(speed, SLOWEST, SLOWEST + 2.5),
    steer: flying ? 0 : steer, // ilmassa ohjaus pyörittää lautaa (surfTricks.js)
    handbrake: fallen || flying ? 0 : controls.handbrake * (1 - behind) * smooth(speed, 4, 7),
  }, dt, ground);

  surf.rise = Math.min(surf.rise, HIGHEST); // jyrkkä harja ei saa heittää lautaa taivaalle
  if (surf.air > 0) fly(surf, right, flying, dt);
  else if (surf.speed < SLOWEST) surf.speed += 5 * dt; // vesi vie aina mukanaan

  const fast = Math.hypot(surf.speed, surf.sideSpeed);
  if (fast > FASTEST) {
    const kept = (FASTEST + (fast - FASTEST) * Math.exp(-2.2 * dt)) / fast;
    surf.speed *= kept;
    surf.sideSpeed *= kept;
  }

  const landed = surf.flights > flights;
  if (landed && missedFlip(surf)) surf.flight.rough = true;
  const rough = landed && surf.flight.rough;
  surf.soak = surf.powder > 0.6 && surf.gap < -2 && !flying ? surf.soak + dt : Math.max(surf.soak - 2 * dt, 0);
  if (!fallen && (rough || surf.soak > DROWN)) {
    surf.fall = FALL;
    surf.soak = 0;
    surf.impact = HIT;
    surf.speed *= 0.55;
    surf.sideSpeed *= 0.3;
  }
  surf.fall = Math.max(surf.fall - dt, 0);
  updateTricks(surf, controls, dt, {
    flights, course: turnTo(surf.heading + surf.driftAngle - along), high: w / column.wide, speed: Math.hypot(surf.speed, surf.sideSpeed),
  });
}

/** Ilmassa: lentorata kaartuu takaisin seinämälle, ja keula seuraa lentosuuntaa, joten alastulo on alamäkeen. */
function fly(surf, right, already, dt) {
  const { x, z } = velocityOf(surf);
  if (!already) {
    const outward = x * right.x + z * right.z;
    const time = Math.max((2 * surf.rise) / GRAVITY, 0) + 0.3;
    surf.pull = outward > 0.8 ? clamp((2 * (-LAND - outward * time)) / time ** 2, -26, 0) : 0;
  }
  const [vx, vz] = [x + right.x * surf.pull * dt, z + right.z * surf.pull * dt];
  surf.heading += surf.driftAngle * (1 - Math.exp(-6 * dt));
  const [sin, cos] = [Math.sin(surf.heading), Math.cos(surf.heading)];
  surf.speed = -sin * vx - cos * vz;
  surf.sideSpeed = -cos * vx + sin * vz;
  surf.driftAngle = Math.atan2(surf.sideSpeed, Math.max(surf.speed, 0.5));
}
