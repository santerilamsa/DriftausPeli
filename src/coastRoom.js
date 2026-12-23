import { ROAD_ROOM } from './room.js';

export const COAST_EDGE = 9; // kaide, muuri tai kallion juuri keskilinjasta (m)
const SOFT_START = ROAD_ROOM.half + 0.3;

/** Rantatien ajettava tila: tavallinen tie, mutta sorapiennar on kapeampi, joten kaide ja kallio ovat lähellä. Kentät kuten tiedostossa room.js. */
export const COAST_ROOM = {
  ...ROAD_ROOM,
  edgeAt: () => COAST_EDGE,
  groundAt: (side, i, distance) => ({ drag: 3, speedDrag: 0.35, depth: Math.min(Math.max((distance - SOFT_START) / (COAST_EDGE - 1.2 - SOFT_START), 0), 1) }),
  roughAt: (side, i, distance) => Math.min(Math.max((distance - ROAD_ROOM.half) / (COAST_EDGE - ROAD_ROOM.half), 0), 1),
};
