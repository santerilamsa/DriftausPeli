import { FOOT, smooth } from './surfWave.js';

/**
 * Surffikentän reitti: aalto kiertää pienen saaren riuttaa, ja surffari kulkee sen edellä vastapäivään. Meri on aina
 * oikealla ja ranta vasemmalla. Lähtö on kohdassa, jossa kuu ja aurinko ovat aallon takana, joten valo tulee läpi.
 */
const AROUND = 24;
const START = 1.30; // lähdön suunta saaren keskeltä (rad)
const SIZE = 187.5; // m

/** Riutan etäisyys saaren keskeltä suunnassa angle (m). */
export const reefAt = (angle) => SIZE * (1 + 0.075 * Math.cos(2 * angle - 0.7) + 0.035 * Math.cos(3 * angle + 1.1));

export const SURF_POINTS = Array.from({ length: AROUND }, (_, i) => {
  const angle = START + (i / AROUND) * Math.PI * 2;
  const reach = reefAt(angle);
  return [reach * Math.cos(angle), -reach * Math.sin(angle)].map((value) => Math.round(value * 10) / 10);
});

/** Ajettava kaista keskilinjan molemmin puolin (m): low on rannan puolen pehmeä raja ja hard kummankin puolen viimeinen. */
export const SURF_LANE = { half: 5, low: 7.4, hard: 10.5 };

/** Rannan etäisyys keskilinjasta (m): lahtia ja niemiä. */
export const shoreAt = (along, length) => {
  const a = (along / length) * Math.PI * 2;
  return 52 + 13 * Math.sin(a * 3 + 0.6) + 7 * Math.sin(a * 5 + 2.1) + 3 * Math.sin(a * 11 + 0.4);
};

/** Pohjan korkeus vedenpinnasta (m, miinus on veden alla) matkalla u keskilinjasta. */
export function bedAt(along, u, length, shore = shoreAt(along, length)) {
  if (u > -8) return -2.3 - 21 * smooth(u, 6, 90) - 0.5 * smooth(u, -8, 0);
  const t = Math.min(Math.max((-u - 8) / (shore - 8), 0), 1.4);
  // Riutan takana on matala laguuni, joka nousee hiekkarantaan.
  return -1.8 - 1.0 * Math.sin(Math.min(t, 1) * Math.PI) + 1.8 * smooth(t, 0.55, 1) + 5 * Math.max(t - 1, 0);
}

export { FOOT };
