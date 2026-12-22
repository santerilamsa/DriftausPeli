import { CARS } from './cars.js';
import { nicknameProblem } from './nickname.js';

/**
 * Pelaajan edistyminen: ennätykset, nimimerkki, pisteet ja paikka auton osille.
 *
 * Pisteet ovat laskureissa, joista kutakin kasvattaa vain yksi selain. Kun tiedot yhdistetään, samasta
 * laskurista jää suurempi luku, joten samat pisteet eivät tule mukaan kahdesti, vaikka yhdistäminen toistuisi.
 * Muodon ja rajat tarkistaa pilvessä firestore.rules: muuta molempia yhdessä.
 */
// 2: nimimerkki ja kierrosajat, 3: ennätysten autot aikojen tilalla. Vanha peli ei kirjoita uudempien tietojen päälle.
export const VERSION = 3;
const RECORD_KEY = /^[a-z0-9-]{1,30}\.p[0-9]{1,4}\.[a-z0-9]{1,8}$/;
const COUNTER_ID = /^[a-z0-9]{8,20}$/;
const NAME = /^[a-z][a-z0-9-]{0,29}$/;
const MAX_RECORD = 9_999_999;
const MAX_POINTS = 999_999_999_999;
const MAX_TIME = 9_999_999_999_999;
const RECORD_CAR = /^[a-z]{1,20}$/; // voi olla uudemmasta peliversiosta
const CAR_ID = new RegExp(`^(${CARS.map(({ id }) => id).join('|')})$`);
const LOOK_PARTS = ['paint', 'rims', 'rimColor', 'spoiler'];

const wholeUpTo = (max) => (value) => Number.isSafeInteger(value) && value > 0 && value <= max;
export const isScore = wholeUpTo(MAX_RECORD);
const isPoints = wholeUpTo(MAX_POINTS);
const isName = (value) => typeof value === 'string' && NAME.test(value);
const isLook = (look) =>
  LOOK_PARTS.every((part) => isName(look?.[part])) && wholeUpTo(MAX_TIME)(look.changed);

const NO_NICK = { name: '', changed: 0 };
/** Tyhjä nimi on poistettu nimimerkki: aikaleima estää toista laitetta palauttamasta sitä. */
const isNick = (nick) => typeof nick?.name === 'string' && wholeUpTo(MAX_TIME)(nick.changed)
  && (nick.name === '' || !nicknameProblem(nick.name));

const pick = (object, keyPattern, isValid) => Object.fromEntries(
  Object.entries(object && typeof object === 'object' ? object : {})
    .filter(([key, value]) => keyPattern.test(key) && isValid(value)),
);

/** Vain kelvolliset tiedot. Vialliset kohdat jäävät pois, eivätkä ne vie muita mukanaan. */
export function cleanProgress(data) {
  const records = pick(data?.records, RECORD_KEY, isScore);
  return {
    version: VERSION,
    records,
    // Auto, jolla ennätys ajettiin. Vanhoista ennätyksistä se puuttuu.
    cars: Object.fromEntries(Object.entries(pick(data?.cars, RECORD_KEY, (car) => typeof car === 'string' && RECORD_CAR.test(car)))
      .filter(([key]) => Object.hasOwn(records, key))),
    nick: isNick(data?.nick) ? { name: data.nick.name, changed: data.nick.changed } : { ...NO_NICK },
    counters: pick(data?.counters, COUNTER_ID, isPoints),
    // Askel 40: pisteillä avatut osat ja autojen valinnat (src/looks.js). Avaamisen säännöt ovat vielä sopimatta.
    unlocked: [...new Set(Array.isArray(data?.unlocked) ? data.unlocked.filter(isName) : [])].sort(),
    // Pelistä poistetun auton valinnat jäävät pois: säännöt hylkäisivät niiden takia koko tallennuksen.
    looks: Object.fromEntries(Object.entries(pick(data?.looks, CAR_ID, isLook)).map(([car, look]) =>
      [car, Object.fromEntries([...LOOK_PARTS, 'changed'].map((part) => [part, look[part]]))])),
  };
}

function mergeMaps(a, b, better) {
  const merged = { ...a };
  for (const [key, value] of Object.entries(b)) {
    if (!Object.hasOwn(merged, key) || better(value, merged[key])) merged[key] = value;
  }
  return merged;
}
const larger = (a, b) => a > b;

/** Ennätyksen auto tulee samasta paikasta kuin ennätys. Tasapisteissä järjestys on aina sama. */
function mergeCars(records, a, b) {
  const cars = {};
  for (const [key, score] of Object.entries(records)) {
    const [car] = [a, b].filter((each) => each.records[key] === score && each.cars[key]).map((each) => each.cars[key]).sort();
    if (car) cars[key] = car;
  }
  return cars;
}
const newerNick = (a, b) => (a.changed > b.changed || (a.changed === b.changed && a.name > b.name) ? a : b);

/** Yhdistää kaksi edistymistä. Järjestyksellä ja toistolla ei ole väliä. */
export function mergeProgress(first, second) {
  const [a, b] = [cleanProgress(first), cleanProgress(second)];
  const records = mergeMaps(a.records, b.records, larger);
  return {
    version: VERSION,
    records,
    cars: mergeCars(records, a, b),
    nick: newerNick(a.nick, b.nick),
    counters: mergeMaps(a.counters, b.counters, larger),
    unlocked: [...new Set([...a.unlocked, ...b.unlocked])].sort(),
    looks: mergeMaps(a.looks, b.looks, (x, y) => x.changed > y.changed),
  };
}

export const totalPoints = ({ counters }) => Object.values(counters).reduce((sum, value) => sum + value, 0);

const sorted = (value) => (value && typeof value === 'object' && !Array.isArray(value)
  ? Object.keys(value).sort().map((key) => [key, sorted(value[key])])
  : value);
/** Onko sisältö sama, kun kenttien järjestystä ei katsota? */
export const sameProgress = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
