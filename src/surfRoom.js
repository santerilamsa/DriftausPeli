import { SURF_LANE } from './surfShape.js';

const { half, hard } = SURF_LANE;

/** Surffikentän ajettava tila: aallon seinämä ja sen edusta. Aalto itse työntää laudan takaisin (surfGround.js). Kentät ovat samat kuin tiedostossa room.js. */
export const SURF_ROOM = {
  half,
  edgeAt: () => hard,
  groundAt: (side, i, distance) => ({ drag: 1, speedDrag: 0.1, depth: Math.min(Math.max((distance - half) / 4, 0), 1) }),
  roughAt: () => 0.12,
  wallNormal: null,
  eye: 8, // heijastukset kuvataan aaltojen yläpuolelta (surroundings.js)
  /** Uusinnan kamerat pysyvät aallon edustalla ja laguunissa, eivät aallon takana (replayDirector.js). */
  filmAt: (side) => (side < 0 ? 21 : -0.6),
};
