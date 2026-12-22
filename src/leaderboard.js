/**
 * Tulostaulun rivit: pelaajan ennätyspisteet kentittäin. Rivin avain on ennätyksen tunniste (src/records.js), joten
 * eri laskutavalla tai eri radalla ajetut pisteet eivät tule samalle listalle.
 * Samat rajat ovat tiedostossa firestore.rules: muuta molempia yhdessä.
 */
// Enempää ei voi saada: pisimmän kentän jokainen metri täydellä luisukulmalla, kertoimella ja bonuksilla on noin 238 000.
export const MAX_SCORE = 250_000;
export const BOARD_SIZE = 10; // näytettävät rivit
export const RANK_LIMIT = 50; // oma sija lasketaan enintään tähän asti
const SCORES_SINCE = 3; // tietojen versio, josta alkaen listalla on pisteitä

/** Vanhasta ennätyksestä ei tiedetä autoa. Auto voi myös olla uudemmasta peliversiosta. */
function rowOf(data, key) {
  const score = data?.version >= SCORES_SINCE && data.nick.name ? data.records[key] : 0;
  return score > 0 && score <= MAX_SCORE ? { name: data.nick.name, car: data.cars[key] ?? '', score } : null;
}

/**
 * Mitä tulostaululla pitää muuttaa, kun pelaajan tiedot muuttuvat pilvessä: [lista, tunniste, rivi tai null = poista].
 * Listalla ovat pelaajan ennätykset täsmälleen silloin, kun hänellä on nimimerkki.
 */
export function boardChanges(saved, next) {
  const changes = [];
  // Versiossa 2 tulostaululla oli kierrosaikoja: pelaajan omat rivit poistuvat, kun hänen tietonsa päivittyvät.
  if (saved?.version === 2 && saved.nick?.name) {
    for (const track of Object.keys(saved.times)) changes.push(['times', track, null]);
  }
  for (const key of new Set([...Object.keys(saved?.records ?? {}), ...Object.keys(next?.records ?? {})])) {
    const [before, after] = [rowOf(saved, key), rowOf(next, key)];
    if (JSON.stringify(before) !== JSON.stringify(after)) changes.push(['scores', key, after]);
  }
  return changes;
}
