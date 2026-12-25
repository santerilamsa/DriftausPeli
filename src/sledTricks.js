import { createRide, updateRide } from './rideModel.js';
import { flipInAir, flipName } from './surfTricks.js';

/**
 * Moottorikelkan temput hyppyreissä: takavoltti omasta napistaan ja whip eli perän heitto sivulle ohjauksella. Ajotuntuma
 * on rideModel.js:n, ja temput vain lisätään sen päälle. Raskas kelkka pyörii hitaammin kuin surffilauta: ajoissa aloitettu
 * voltti ehtii ympäri, mutta myöhään aloitettu jää kesken ja alastulo menee pieleen. Pisteet laskee race.js.
 */
const FLIP = { rate: [4.4, 8.2], last: 0.25, again: Infinity, spare: 0.16 }; // rad/s; s maahan: myöhemmin voltti ei enää lähde; s
export const MISS = 1; // rad; näin paljon kesken jäänyt voltti on kaatuminen
const TALL = 0.9; // s; tätä lyhyemmässä hypyssä voltti ei lähde lainkaan
const WHIP = { angle: 0.85, rate: 6.5, back: 0.32, least: 0.3 }; // rad; 1/s; s ennen maata kelkka suoristuu; s, lyhyempi heitto ei ole temppu
const HOLD = 0.1; // s; ponnistuksesta jäänyt ohjaus ei vielä heitä perää
const CRASH = { speed: 0.55, impact: 8, stumble: 1.1 };

export const createSled = (place, spec) => ({
  ...createRide(place, spec),
  whip: 0, // perän heitto kulkusuuntaan nähden (rad)
  flipX: 0, flipY: 1, // voltin kulman sini ja kosini tallenteelle
  flipRate: 0, flipLeft: 0, flipped: 0, flipHeld: false, flipAsked: false,
  held: 0, // tämän lennon heiton kesto (s)
});

function land(sled) {
  const { flight } = sled;
  const missed = sled.flipLeft > MISS;
  if (missed) {
    flight.rough = true;
    flight.clean = false;
    sled.speed *= CRASH.speed;
    sled.sideSpeed *= CRASH.speed;
    sled.stumble = CRASH.stumble;
    sled.impact = Math.max(sled.impact, CRASH.impact);
  }
  const whipped = sled.held > WHIP.least;
  flight.flips = missed ? 0 : sled.flipped;
  flight.grab = whipped ? sled.held : 0;
  const name = [flight.flips && flipName(flight.flips), whipped && 'Whip'].filter(Boolean).join(' + ');
  if (name) flight.name = name; // tavallinen hyppy lasketaan ilman nimeä
  sled.held = sled.flipped = 0;
  sled.flipHeld = sled.flipAsked = false;
}

export function updateSled(sled, controls, dt, ground) {
  const { flights } = sled;
  updateRide(sled, controls, dt, ground);
  if (sled.flights > flights) land(sled);
  let wanted = 0;
  if (sled.air > 0) {
    const left = (sled.rise + Math.sqrt(sled.rise ** 2 + 19.6 * sled.air)) / 9.81;
    flipInAir(sled, controls.flip > 0.5 && sled.airTime + left > TALL, left, dt, FLIP);
    if (sled.airTime > HOLD && left > WHIP.back && Math.abs(controls.steer) > 0.2) wanted = controls.steer * WHIP.angle;
    if (Math.abs(sled.whip) > 0.4) sled.held += dt;
  } else {
    sled.flipLeft = Math.max(sled.flipLeft - 9 * dt, 0); // melkein valmis voltti suoristuu maahan
    sled.flipRate = 0;
  }
  sled.whip += (wanted - sled.whip) * (1 - Math.exp(-(sled.air > 0 && wanted ? WHIP.rate : 11) * dt));
  if (Math.abs(sled.whip) < 1e-4) sled.whip = 0;
  sled.flipX = -Math.sin(sled.flipLeft);
  sled.flipY = Math.cos(sled.flipLeft);
}
