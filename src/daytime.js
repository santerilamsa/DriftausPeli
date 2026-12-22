const KEY = 'driftauspeli.vuorokaudenaika';
export const NIGHT = 'yo';
export const DAY = 'paiva';

/** Kenttä valittuna vuorokaudenaikana. Kentällä, jolla ei ole päivää, on aina yö. */
export function atTime(level, time) {
  return time === DAY && level.day ? { ...level, theme: { ...level.theme, ...level.day } } : level;
}

/** Valittu vuorokaudenaika muistetaan tässä selaimessa. Jos selain estää tallennuksen, valinta säilyy sivun sulkemiseen asti. */
export function createTimeChoice(getStorage = () => localStorage) {
  let time = NIGHT;
  try {
    if (getStorage().getItem(KEY) === DAY) time = DAY;
  } catch {
    // Tallennustilaa ei saa lukea: aloitetaan yöstä.
  }
  return {
    get: () => time,
    set(next) {
      time = next === DAY ? DAY : NIGHT;
      try {
        getStorage().setItem(KEY, time);
      } catch {
        // Valinta jää tämän istunnon ajaksi.
      }
    },
  };
}
