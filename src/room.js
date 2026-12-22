import { EDGE_OFFSET, ROAD_WIDTH } from './road.js';

// Pehmeä piennar jarruttaa sitä enemmän, mitä kauempana tieltä auto on.
const SOFT_START = ROAD_WIDTH / 2 + 0.3;
const SOFT_FULL = EDGE_OFFSET - 1.5;
const VERGE = { drag: 3, speedDrag: 0.35 }; // m/s² ja 1/s

/**
 * Tavallisen tien ajettava tila: vakiolevyinen tie, hidastava piennar ja seinä vakioetäisyydellä.
 * Kentällä voi olla oma tilansa (circuitRoom.js), jossa on samat kentät:
 * half on ajoradan puolikas, edgeAt seinän etäisyys keskilinjasta, groundAt pinnan hidastus
 * ajoradan ulkopuolella ja wallNormal seinän suunta, jos se ei kulje tien suuntaisesti.
 * side on 1 oikealla ja -1 vasemmalla, i on näytepisteen numero.
 */
export const ROAD_ROOM = {
  half: ROAD_WIDTH / 2,
  edgeAt: () => EDGE_OFFSET,
  /** Paluuarvo: depth 0…1 = kuinka täysi hidastus on, drag ja speedDrag = hidastus täysimmillään. */
  groundAt: (side, i, distance) => ({ ...VERGE, depth: Math.min(Math.max((distance - SOFT_START) / (SOFT_FULL - SOFT_START), 0), 1) }),
  /** Tärinä 0…1 etäisyydellä distance keskilinjasta. */
  roughAt: (side, i, distance) => Math.min(Math.max((distance - ROAD_WIDTH / 2) / (EDGE_OFFSET - ROAD_WIDTH / 2), 0), 1),
  wallNormal: null,
};
