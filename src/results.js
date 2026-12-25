import { rideOf } from './rides.js';

/**
 * Kierroksen tulos lukuna, jossa suurempi on aina parempi: driftipisteet tai aika-ajossa se, paljonko millisekunteja
 * jäi alle rajan TIME_CAP. Näin ennätykset, tulostaulu ja moninpeli toimivat samoin joka kentässä, eivätkä
 * pilven säännöt (firestore.rules, database.rules.json) tarvitse ajoille omaa muotoa.
 */
export const TIME_CAP = 250_000; // ms; sama kuin suurin pistemäärä (leaderboard.js). Hitaampi kierros ei ole ennätys.

/** Ajetaanko kentällä aikaa vastaan (rides.js) eikä driftipisteistä. */
export const isTimed = (level) => Boolean(rideOf(level?.ride)?.timed);

export const resultOf = (level, race) => (isTimed(level) ? Math.max(TIME_CAP - Math.round(race.time * 1000), 0) : race.score);

/** Kierrosaika muodossa 1:33,45. */
export function lapText(seconds) {
  const hundredths = Math.floor(Math.round(seconds * 1000) / 10);
  const rest = String(hundredths % 6000).padStart(4, '0');
  return `${Math.floor(hundredths / 6000)}:${rest.slice(0, 2)},${rest.slice(2)}`;
}

/** Tulos taulukkoon: pisteet tai aika. */
export function resultText(level, result) {
  if (!isTimed(level)) return result.toLocaleString('fi-FI');
  return result > 0 ? lapText((TIME_CAP - result) / 1000) : `yli ${lapText(TIME_CAP / 1000)}`;
}
/** Tulos lauseeseen. */
export const resultPhrase = (level, result) => `${resultText(level, result)}${isTimed(level) ? '' : ' pistettä'}`;
