import { TRAIL } from './fellShape.js';

const { half, soft, hard } = TRAIL;

/**
 * Tunturiradan ajettava tila: tampattu ura ja sen vieressä syvä irtolumi. Seinää ei ole: irtolumi jarruttaa ja työntää
 * takaisin uralle (rideGround.js). Kentät ovat samat kuin tiedostossa room.js.
 */
export const FELL_ROOM = {
  half,
  edgeAt: () => hard,
  groundAt: (side, i, distance) => ({ drag: 1.5, speedDrag: 0.12, depth: Math.min(Math.max((distance - half) / 2.5, 0), 1) }),
  roughAt: (side, i, distance) => Math.min(Math.max((distance - half + 0.4) / 2.5, 0), 1) * 0.5,
  wallNormal: null,
  soft,
  gate: { height: 4.6, banner: 0.95, columns: 44, reach: hard + 0.5 },
};
