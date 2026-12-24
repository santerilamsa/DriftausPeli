import { RIDES, rideOf } from './rides.js';

const CARS_ONLY = 'autot';

/** Kentän kategoria: sen oma ajoneuvo (src/rides.js) tai autot. */
export const categoryOf = (level) => rideOf(level.ride)?.id ?? CARS_ONLY;

/** Valikon ja tulostaulun kategoriat, joissa on kenttiä: [{ id, name, levels }]. Autot ovat ensin. */
export function categoriesOf(levels) {
  return [{ id: CARS_ONLY, category: 'Autot' }, ...RIDES]
    .map(({ id, category }) => ({ id, name: category, levels: levels.filter((level) => categoryOf(level) === id) }))
    .filter((category) => category.levels.length);
}
