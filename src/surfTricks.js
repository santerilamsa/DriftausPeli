/**
 * Surffin temput. Ilmassa ohjaus pyörittää lautaa ja surffaajaa, käsijarru tarttuu laudan varvaspuolen reunaan (Indy) ja
 * jarru kantapuolen reunaan (Method). Voltti lähtee omasta napistaan ja pyörii aina täyden kierroksen: sen vauhti sovitetaan
 * jäljellä olevaan ilma-aikaan, mutta liian myöhään aloitettu voltti jää kesken ja lauta kaatuu. Seinämällä jokainen terävä suunnanvaihto on käännös. Pyörähdys on erillään
 * kulkusuunnasta (heading), joten kamera ei pyöri mukana. Pisteet laskee race.js.
 */
const SPIN = 7.4; // rad/s; täysi kierros vajaassa sekunnissa
const HOLD = 0.12; // s; ponnistuksesta jäänyt ohjaus ei vielä pyöritä
const HELP = 0.26; // s; näin lähellä vettä lauta hakeutuu itse lähimpään puolikkaaseen kierrokseen
const GRAB = 9; // 1/s; otteen nopeus
const LEVEL = 0.4; // rad; suurin ero puhtaassa alastulossa
const BOARD_FLIP = { rate: [6.2, 11], last: 0.5, again: 0.9, spare: 0.14, miss: 1 }; // rad/s; s vettä ennen, jolloin uuden painalluksen tai pohjassa pidetyn napin voltti vielä lähtee; s; rad
const TURN = { least: 0.8, speed: 7.5, quiet: 0.7 }; // rad, m/s ja rad/s: pienempi mutka ei ole temppu

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const turnTo = (error) => Math.atan2(Math.sin(error), Math.cos(error));

export const createTricks = () => ({
  spin: 0, // laudan kierto kulkusuuntaan nähden (rad)
  spinRate: 0,
  spinX: 0, spinY: 1, // sama kulma tallenteelle: sini ja kosini eivät hyppää täydessä kierroksessa
  grab: 0, // -1 Method … 1 Indy
  spun: 0, // tämän lennon kierto (rad)
  held: 0, // tämän lennon ote (s)
  grabbed: 0, // otteen suunta
  flipX: 0, flipY: 1, // voltin kulman sini ja kosini tallenteelle
  flipRate: 0,
  flipLeft: 0, // käynnissä olevasta voltista jäljellä (rad)
  flipped: 0, // tämän lennon aloitetut voltit
  flipHeld: false,
  flipAsked: false, // painallus odottaa vuoroaan
  carve: null, // käynnissä oleva käännös seinämällä
  turned: 0, // edellisen pisteitä antaneen käännöksen suunta
  cuts: 0, // valmiit käännökset; uusin on kentässä cut: { name, size }
  cut: null,
});

/** Voltin nimi pistelaskuriin. */
export const flipName = (flips) => ['Takavoltti', 'Tuplavoltti', 'Triplavoltti'][Math.min(flips, 3) - 1];

/** Lennon nimi pistelaskuriin: esimerkiksi '360 + Indy'. */
function nameOf(flips, half, grabbed, held) {
  const parts = [];
  if (flips > 0) parts.push(flipName(flips));
  if (half > 0) parts.push(`${half * 180}`);
  if (held > 0.15) parts.push(grabbed > 0 ? 'Indy' : 'Method');
  return parts.join(' + ') || 'Ilmahyppy';
}

/** Takavoltti: keula nousee ja koko lauta pyörii surffaajan mukana ympäri. Kelkka pyörii omilla luvuillaan (sledTricks.js). */
export function flipInAir(surf, wanted, left, dt, FLIP = BOARD_FLIP) {
  // Harjalla lauta voi hipaista vettä heti lähdön jälkeen, joten painallus odottaa hetken.
  if (wanted && !surf.flipHeld) surf.flipAsked = true;
  if ((wanted || surf.flipAsked) && surf.airTime > HOLD && surf.flipLeft === 0 && left > (surf.flipAsked ? FLIP.last : FLIP.again)) {
    surf.flipLeft = Math.PI * 2;
    surf.flipped++;
    surf.flipAsked = false;
  }
  surf.flipHeld = wanted;
  if (surf.flipLeft === 0) return;
  const rate = clamp(surf.flipLeft / Math.max(left - FLIP.spare, 0.05), ...FLIP.rate);
  surf.flipRate += (rate - surf.flipRate) * (1 - Math.exp(-14 * dt));
  surf.flipLeft = Math.max(surf.flipLeft - surf.flipRate * dt, 0);
  if (surf.flipLeft === 0) surf.flipRate = 0;
}

/** Osuiko lauta veteen kesken voltin? */
export const missedFlip = (surf) => surf.flipLeft > BOARD_FLIP.miss;

function spinInAir(surf, { steer, handbrake, brake, flip = 0 }, height, dt) {
  // Aika veteen: surffin ohjattu lento tietää alastulokohtansa (surfModel.js), muuten vesi on suunnilleen paikallaan.
  const left = surf.left || (surf.rise + Math.sqrt(surf.rise ** 2 + 19.6 * Math.max(height, 0))) / 9.81;
  flipInAir(surf, flip > 0.5, left, dt);
  const free = surf.airTime > HOLD && left > HELP;
  const nearest = Math.round(surf.spin / Math.PI) * Math.PI;
  const wanted = free && Math.abs(steer) > 0.2 ? steer * SPIN : clamp((nearest - surf.spin) * 11, -SPIN, SPIN);
  surf.spinRate += (wanted - surf.spinRate) * (1 - Math.exp(-(free ? 9 : 22) * dt));
  surf.spin += surf.spinRate * dt;
  surf.spun += surf.spinRate * dt;
  const grab = !free ? 0 : handbrake > 0.4 ? 1 : brake > 0.4 ? -1 : 0;
  surf.grab += (grab - surf.grab) * (1 - Math.exp(-GRAB * dt));
  if (grab && Math.abs(surf.grab) > 0.6) {
    surf.held += dt;
    surf.grabbed = grab;
  }
}

/** Lento päättyi: kierrokset pyöristyvät puolikkaisiin, ja vino alastulo ei ole puhdas. */
function land(surf) {
  const { flight } = surf;
  const half = Math.round(Math.abs(surf.spun) / Math.PI);
  const miss = Math.abs(turnTo(2 * surf.spin)) / 2;
  flight.half = half;
  flight.grab = surf.held;
  flight.clean &&= miss < LEVEL;
  flight.flips = missedFlip(surf) ? 0 : surf.flipped;
  flight.name = nameOf(flight.flips, half, surf.grabbed, surf.held);
  surf.spun = surf.held = surf.grabbed = surf.flipped = 0;
  surf.flipHeld = surf.flipAsked = false;
}

/** Seinämän käännös: yhtäjaksoinen kaarre samaan suuntaan. Joka toisen pitää olla ylös ja joka toisen alas. high on kohta seinämällä, 0 juuri ja 1 harja. */
function carveOn(surf, course, speed, high, steer, dt) {
  const { carve } = surf;
  const rate = carve ? turnTo(course - carve.course) / dt : 0;
  const way = Math.abs(rate) > TURN.quiet ? Math.sign(rate) : 0;
  if (!carve || (way && way !== carve.way) || (!way && (carve.rest += dt) > 0.12)) {
    if (carve && carve.angle > TURN.least && speed > TURN.speed && carve.way !== surf.turned) {
      surf.turned = carve.way;
      const at = carve.high / carve.angle;
      const top = at > 0.55 && carve.way > 0; // harjalta alas rantaan päin
      surf.cuts++;
      surf.cut = { name: top ? (carve.slide > 0.4 ? 'Snap' : 'Yläkäännös') : at < 0.4 ? 'Pohjakäännös' : 'Kaarros', size: Math.min(carve.angle, 2.4) * Math.min(speed / 11, 1.4) * (top ? 1.5 : 1) };
    }
    surf.carve = { course, way, angle: 0, high: 0, slide: 0, rest: 0 };
    return;
  }
  const turned = Math.abs(rate) * dt;
  carve.course = course;
  if (!way) return;
  carve.rest = 0;
  if (steer * way < 0.3) return; // aallon itse kääntämä lauta ei ole pelaajan temppu
  carve.angle += turned;
  carve.high += turned * high;
  carve.slide = Math.max(carve.slide, Math.abs(surf.driftAngle));
}

/**
 * Edistää temppuja ajomallin askeleen jälkeen. state: flights ennen askelta, course kulkusuunta seinämään nähden,
 * high kohta seinämällä ja speed.
 */
export function updateTricks(surf, controls, dt, { flights, course, high, speed }) {
  if (surf.flights > flights) land(surf);
  if (surf.fall > 0) {
    surf.spin = surf.spinRate = surf.spun = surf.held = surf.grab = surf.flipLeft = surf.flipRate = surf.flipped = 0;
    surf.carve = null;
  } else if (surf.air > 0) {
    spinInAir(surf, controls, surf.air, dt);
    surf.carve = null;
    surf.turned = 0;
  } else {
    // Vedessä lauta kääntyy loppuun menosuuntaan: puolikkaan jälkeen samaan suuntaan kuin ilmassa.
    const whole = Math.PI * 2;
    const goal = Math.round((surf.spin + Math.sign(surf.spinRate) * 0.01) / whole) * whole;
    surf.spin += (goal - surf.spin) * (1 - Math.exp(-9 * dt));
    if (Math.abs(goal - surf.spin) < 0.02) surf.spin = surf.spinRate = 0;
    surf.grab *= Math.exp(-14 * dt);
    surf.flipLeft = Math.max(surf.flipLeft - BOARD_FLIP.rate[1] * dt, 0); // melkein valmis voltti suoristuu veteen
    surf.flipRate = 0;
    carveOn(surf, course, speed, high, controls.steer, dt);
  }
  surf.spinX = Math.sin(surf.spin);
  surf.spinY = Math.cos(surf.spin);
  surf.flipX = -Math.sin(surf.flipLeft);
  surf.flipY = Math.cos(surf.flipLeft);
}
