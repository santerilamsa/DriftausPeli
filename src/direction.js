import { createChoice } from './choice.js';
import { FINISH_SAMPLE } from './race.js';

const KEY = 'driftauspeli.ajosuunta';
export const FORWARD = 'tavallinen';
export const REVERSE = 'vastasuunta';
export const DIRECTIONS = [[FORWARD, 'Tavallinen'], [REVERSE, 'Vastasuunta']];

/** Valittu ajosuunta muistetaan tässä selaimessa. */
export const createDirectionChoice = (getStorage) => createChoice(KEY, [FORWARD, REVERSE], getStorage);

/** Autojen kentät voi ajaa molempiin suuntiin. Muilla ajoneuvoilla hyppyrit ja aalto on tehty yhteen suuntaan. */
export const hasDirections = (level) => !level.ride;

/** Kenttä valittuun suuntaan ajettuna. Vastasuunnalla on oma ennätys (records.js), mutta samat mitalirajat. */
export const inDirection = (level, direction) => (direction === REVERSE && hasDirections(level) ? { ...level, reverse: true } : level);

/** Kentät kumpaankin suuntaan, joihin ne voi ajaa. */
export const everyWay = (levels) => levels.flatMap((level) => (hasDirections(level) ? [level, inDirection(level, REVERSE)] : [level]));

/**
 * Sama rata toiseen suuntaan. Maailma rakennetaan aina tavallisen radan mukaan, ja tästä näkymästä luetaan vain ajaminen:
 * lähtö, kierros ja uusinta. Maaliviiva on molemmissa samassa näytepisteessä, joten portti kelpaa sellaisenaan.
 * forward on tavallinen rata, josta kaikuvat osuudet luetaan.
 */
export function reverseTrack(track) {
  const { samples, length, room } = track;
  const count = samples.length;
  const indexOf = (i) => (((2 * FINISH_SAMPLE - i) % count) + count) % count;
  const reversed = samples.map((_, i) => {
    const sample = samples[indexOf(i)];
    const turned = { ...sample, tangent: sample.tangent.clone().negate(), right: sample.right.clone().negate() };
    if (sample.grade !== undefined) turned.grade = -sample.grade;
    return turned;
  });
  const sides = Object.fromEntries(['edgeAt', 'groundAt', 'roughAt', 'wallNormal', 'bankAt']
    .filter((name) => room[name])
    .map((name) => [name, (side, i, ...rest) => room[name](-side, indexOf(i), ...rest)]));
  return { samples: reversed, length, room: { ...room, ...sides }, forward: track };
}

/** Rata siihen suuntaan, johon kenttä ajetaan. */
export const drivenTrack = (level, track) => (level.reverse ? reverseTrack(track) : track);

/** Lähtöpaikka radan alussa, oikealla kaistalla. */
export function startOf({ samples: [{ position, right, tangent }] }) {
  return { x: position.x + right.x * 2.6, y: position.y, z: position.z + right.z * 2.6, heading: Math.atan2(-tangent.x, -tangent.z) };
}
