import { SCORING } from './race.js';

/** Radan muodon tunniste (FNV-1a): eri muotoisella radalla on oma ennätyksensä. */
function shapeId(points) {
  let hash = 0x811c9dc5;
  for (const character of JSON.stringify(points)) hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(36);
}

/** Radan tunniste kierrosajoille. Laskutapa ei vaikuta aikaan. */
export const trackKey = ({ id, points }) => `${id}.${shapeId(points)}`;

/** Ennätyksen tunniste. Kun laskutapa tai rata muuttuu, tunniste vaihtuu ja vanha ennätys jää lukematta. */
export const recordKey = ({ id, points }) => `${id}.p${SCORING}.${shapeId(points)}`;
