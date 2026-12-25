import { SCORING, TIMING } from './race.js';
import { isTimed } from './results.js';
import { rideOf } from './rides.js';

/** Radan muodon tunniste (FNV-1a): eri muotoisella radalla on oma ennätyksensä. */
function shapeId(points) {
  let hash = 0x811c9dc5;
  for (const character of JSON.stringify(points)) hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(36);
}

/** Ennätyksen tunniste. Kun laskutapa tai rata muuttuu, tunniste vaihtuu ja vanha ennätys jää lukematta. Vastasuunnalla on oma tunnisteensa. */
export const recordKey = (level) => `${level.id}${level.reverse ? '-r' : ''}.p${isTimed(level) ? TIMING : rideOf(level.ride)?.scoring ?? SCORING}.${shapeId(level.points)}`;
