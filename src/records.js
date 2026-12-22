import { SCORING } from './race.js';

/** Radan muodon tunniste (FNV-1a): eri muotoisella radalla on oma ennätyksensä. */
function shapeId(points) {
  let hash = 0x811c9dc5;
  for (const character of JSON.stringify(points)) hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(36);
}

// Kun laskutapa tai rata muuttuu, avain vaihtuu ja vanha ennätys jää lukematta.
const key = ({ id, points }) => `driftauspeli.ennatys.${id}.p${SCORING}.${shapeId(points)}`;

/** Kentän paras tulos tällä selaimella. Selain voi estää tallennuksen, jolloin ennätystä ei vain muisteta. */
export function readRecord(level) {
  try {
    return Number(localStorage.getItem(key(level))) || 0;
  } catch {
    return 0;
  }
}

/** Tallentaa tuloksen, jos se on uusi ennätys, ja kertoo oliko se. */
export function saveRecord(level, score) {
  if (score <= readRecord(level)) return false;
  try {
    localStorage.setItem(key(level), String(score));
  } catch {
    // Tulos näytetään silti.
  }
  return true;
}
