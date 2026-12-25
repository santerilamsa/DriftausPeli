import { createChoice } from './choice.js';

const KEY = 'driftauspeli.vuorokaudenaika';
export const NIGHT = 'yo';
export const DAY = 'paiva';

/** Kenttä valittuna vuorokaudenaikana. Kentällä, jolla ei ole päivää, on aina yö. */
export function atTime(level, time) {
  return time === DAY && level.day ? { ...level, theme: { ...level.theme, ...level.day } } : level;
}

/** Valittu vuorokaudenaika muistetaan tässä selaimessa. */
export const createTimeChoice = (getStorage) => createChoice(KEY, [NIGHT, DAY], getStorage);
