import { ROAD_ROOM } from './room.js';

/** Osuudet kierroksesta: nousu kallioiden väliin alkaa ja lasku laaksoon päättyy. Näiden ulkopuolella ajetaan laaksossa. */
export const VALLEY = { ends: 0.262, begins: 0.93 };

/** Tien puolikas leveys hiekkavallin tai muurin juureen (m): laaksossa piennar on leveämpi. */
const WIDTH = { valley: 10.4, hills: 9.4 };
const SOFTEN = 26; // leveyden muutoksen puolikas pituus (näytepisteitä)
const TAPER = 8; // valli madaltuu muurin kohdalle näin pitkällä matkalla (näytepisteitä)
/** Matalat tukimuurit rinteen puolella: [puoli, mistä, mihin osuutena kierroksesta]. */
export const WALLS = [
  [1, 0.578, 0.664], [-1, 0.662, 0.738], [1, 0.736, 0.826], // ylätien reuna ja hiusneulat
  [-1, 0.85, 0.888], [1, 0.89, 0.924], // laskun mutkat
];
/** Hiekkavalli: kentät kuten jääradan lumivallissa (iceRoom.js). */
const BANK = { depth: 2.1, push: 15, drag: 4.6, hard: 0.8, view: 1 };
const SOFT_START = ROAD_ROOM.half + 0.3;

/** Aavikkotien ajettava tila: tavallinen tie, hiekkainen piennar ja reunana pehmeä hiekkavalli tai tukimuuri. Kentät kuten tiedostossa room.js; bankAt kuten soramontussa. */
export function createDesertRoom({ samples }) {
  const count = samples.length;
  const wrap = (i) => ((i % count) + count) % count;
  const wanted = samples.map((_, i) => (i / count < VALLEY.ends || i / count > VALLEY.begins ? WIDTH.valley : WIDTH.hills));
  const edges = wanted.map((_, i) => {
    let sum = 0;
    for (let j = -SOFTEN; j <= SOFTEN; j++) sum += wanted[wrap(i + j)];
    return sum / (2 * SOFTEN + 1);
  });
  const banks = Object.fromEntries([-1, 1].map((side) => [side, samples.map((_, i) => {
    let share = 1;
    for (const [at, from, to] of WALLS) {
      if (at !== side) continue;
      share = Math.min(share, Math.min(Math.max(Math.max(from * count - i, i - to * count) / TAPER, 0), 1));
    }
    return share === 1 ? BANK : { ...BANK, depth: BANK.depth * share, view: 0.1 + (BANK.view - 0.1) * share };
  })]));
  return {
    ...ROAD_ROOM,
    edgeAt: (side, i) => edges[i],
    groundAt: (side, i, distance) => ({ drag: 3, speedDrag: 0.35, depth: Math.min(Math.max((distance - SOFT_START) / (edges[i] - 1.5 - SOFT_START), 0), 1) }),
    roughAt: (side, i, distance) => Math.min(Math.max((distance - ROAD_ROOM.half) / (edges[i] - ROAD_ROOM.half), 0), 1),
    bankAt: (side, i) => banks[side][i],
  };
}
