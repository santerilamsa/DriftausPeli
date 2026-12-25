import { LANE } from './motoShape.js';

const { half, soft, hard } = LANE;

/**
 * Motocrossradan ajettava tila: tallattu rata, vallit ja niiden takana pehmeä maa, joka jarruttaa ja työntää takaisin
 * (rideGround.js). Kentät ovat samat kuin tiedostossa room.js.
 */
export const MOTO_ROOM = {
  half,
  edgeAt: () => hard,
  groundAt: (side, i, distance) => ({ drag: 1.5, speedDrag: 0.12, depth: Math.min(Math.max((distance - half) / 2.5, 0), 1) }),
  roughAt: (side, i, distance) => 0.22 + Math.min(Math.max((distance - half) / 2.5, 0), 1) * 0.5,
  wallNormal: null,
  soft,
  gate: { inflated: true, height: 4.7, reach: hard + 1.1 },
};
