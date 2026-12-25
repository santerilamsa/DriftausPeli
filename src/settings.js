import { cleanKeys } from './keyBindings.js';
import { AUTO, QUALITY } from './quality.js';

const KEY = 'driftauspeli.asetukset';
export const DEAD_ZONE = { usual: 0.1, most: 0.3 }; // tatin kuollut alue, osuus koko liikkeestä

const portion = (value, usual, most = 1) => (Number.isFinite(value) ? Math.min(Math.max(value, 0), most) : usual);

/** Täydet asetukset mistä tahansa tallennetusta tiedosta. Viallinen kohta saa oletuksen, eikä se vie muita mukanaan. */
export function cleanSettings(saved) {
  const from = saved && typeof saved === 'object' ? saved : {};
  return {
    graphics: typeof from.graphics === 'string' && Object.hasOwn(QUALITY, from.graphics) ? from.graphics : AUTO,
    volume: portion(from.volume, 1),
    engine: portion(from.engine, 1),
    effects: portion(from.effects, 1),
    rivals: from.rivals !== false,
    rumble: from.rumble !== false,
    deadZone: portion(from.deadZone, DEAD_ZONE.usual, DEAD_ZONE.most),
    keys: cleanKeys(from.keys),
  };
}

/** Asetukset muistetaan tässä selaimessa. Jos selain estää tallennuksen, ne säilyvät sivun sulkemiseen asti. */
export function createSettings(getStorage = () => localStorage) {
  let saved = null;
  try {
    saved = JSON.parse(getStorage().getItem(KEY));
  } catch {
    // Tallennustilaa ei saa lukea tai tieto on viallinen: käytetään oletuksia.
  }
  let settings = cleanSettings(saved);
  return {
    get: () => settings,
    /** Vaihtaa annetut kohdat ja palauttaa kaikki asetukset. */
    set(changes) {
      settings = cleanSettings({ ...settings, ...changes });
      try {
        getStorage().setItem(KEY, JSON.stringify(settings));
      } catch {
        // Asetukset jäävät tämän istunnon ajaksi.
      }
      return settings;
    },
  };
}
