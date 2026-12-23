import { ROAD_ROOM } from './room.js';

export const VILLAGE_EDGE = 8.5; // vuoritien kaide tai kivimuuri keskilinjasta (m)
export const STREET_EDGE = 7.6; // kylän kadun reunakivi keskilinjasta (m)
/** Kylän katu osuutena kierroksesta. Se jatkuu lähtöpaikan yli. */
export const STREET = { from: 0.952, to: 0.146 };
const NARROWING = 0.012; // katu kapenee kylän portilla näin pitkällä osuudella
const SOFTEN = 0.006; // kivetyksen ja vuoristotien pientareen vaihtumisen pituus

const clamp = (value) => Math.min(Math.max(value, 0), 1);
/** Kuinka täysin ollaan kylän kadulla, 0…1. place on osuus kierroksesta. */
export function streetShare(place) {
  const inside = place > 0.5 ? place - STREET.from : STREET.to - place;
  return clamp(inside / SOFTEN);
}

/** Ajettavan alueen reuna keskilinjasta (m). */
export function edgeOf(place) {
  const inside = clamp((place > 0.5 ? place - STREET.from : STREET.to - place) / NARROWING);
  return VILLAGE_EDGE + (STREET_EDGE - VILLAGE_EDGE) * inside * inside * (3 - 2 * inside);
}

/**
 * Japanilaisen kylän ajettava tila. Vuorella tie ja kouru vievät 6,3 m, ja kapea piennar hidastaa hieman.
 * Kylässä kiveys jatkuu seinästä seinään, joten siellä voi luisua koko leveydellä. Kentät kuten tiedostossa room.js.
 */
export function createVillageRoom({ samples }) {
  const verge = samples.map((_, i) => 1 - streetShare(i / samples.length));
  const edges = samples.map((_, i) => edgeOf(i / samples.length));
  const { half } = ROAD_ROOM;
  return {
    half,
    edgeAt: (side, i) => edges[i],
    groundAt: (side, i, distance) => ({ drag: 2.5, speedDrag: 0.3, depth: verge[i] * clamp((distance - half - 0.7) / (VILLAGE_EDGE - 1.4 - half)) }),
    /** Kivetys tärisyttää aavistuksen, ja vuoren piennar enemmän. */
    roughAt: (side, i, distance) => 0.07 * (1 - verge[i]) + verge[i] * clamp((distance - half - 0.4) / (VILLAGE_EDGE - half)),
    wallNormal: null,
  };
}
