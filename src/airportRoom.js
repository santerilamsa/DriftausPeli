import { findTurns } from './turns.js';

/** Kiitorata: itäpää, länsipää, puolikas leveys ja kynnyksen paikka (m). Keskilinja on z = 0, ja kilpailu ajetaan länteen. */
export const RUNWAY = { east: 150, west: -900, half: 30, threshold: -20 };
/** Betoninen asemataso. */
export const APRON = { left: -502, right: 58, top: 134, bottom: 352 };
/** Kiitoradan suuntainen rullaustie, joka jatkuu radan ulkopuolellakin. */
export const PARALLEL = { z: 102, half: 8.2, west: -640, east: 100 };

/** Ajettavan alueen puolikas leveys (m) ja siitä päällystetty osa. Rullausteillä päällysteen ja esteen välissä on nurmipiennar. */
const WIDTH = { runway: 12, pad: 13, taxi: 11.4, apron: 10.5 };
export const PAVED = { runway: 12, pad: 16, taxi: 8.2, apron: 10.5 };
const SOFTEN = 14; // leveyden muutoksen puolikas pituus (näytepisteitä)
const GATE = { height: 5.6, banner: 1.3, columns: 60 };
const clamp = (value) => Math.min(Math.max(value, 0), 1);

/** Mikä osa kenttää on kohdassa (x, z): kiitorata, sen pään kääntöpaikka, asemataso vai rullaustie. */
export function zoneOf({ x, z }) {
  if (z < 31 && x > -560) return 'runway';
  if (x < -575) return 'pad';
  return x > APRON.left && x < APRON.right && z > APRON.top + 4 ? 'apron' : 'taxi';
}

/** Lentokentän ajettava tila. Kentät kuten tiedostossa room.js; kindAt kertoo, mikä este reunassa seisoo. */
export function createAirportRoom(track) {
  const { samples } = track;
  const count = samples.length;
  const wrap = (i) => ((i % count) + count) % count;
  const zones = samples.map(({ position }) => zoneOf(position));
  const smooth = (values) => values.map((_, i) => {
    let sum = 0;
    for (let j = -SOFTEN; j <= SOFTEN; j++) sum += values[wrap(i + j)];
    return sum / (2 * SOFTEN + 1);
  });
  const edges = smooth(zones.map((zone) => WIDTH[zone]));
  const verge = smooth(zones.map((zone) => (zone === 'taxi' ? 1 : 0)));

  // Mutkan sisäreunassa on rengasrivi ja ulkoreunassa vesiesteitä, muualla matala puomi tai betonieste.
  const { turns } = findTurns(track);
  const kinds = Object.fromEntries([-1, 1].map((side) => [side, zones.map((zone) => (zone === 'apron' ? 'block' : 'low'))]));
  for (const { from, to, way } of turns) {
    const long = wrap(to - from);
    for (let n = Math.round(long * 0.22); n <= long * 0.78; n++) kinds[way][wrap(from + n)] = 'tyres';
    for (let n = 2; n <= long + 12; n++) if (kinds[-way][wrap(from + n)] !== 'tyres') kinds[-way][wrap(from + n)] = 'water';
  }
  /** 0…1: kuinka syvällä nurmella auto on. */
  const grassy = (i, distance) => verge[i] * clamp((distance - PAVED.taxi) / 1.4);
  return {
    half: 12,
    gate: GATE,
    turns,
    edgeAt: (side, i) => edges[i],
    zoneAt: (i) => zones[i],
    kindAt: (side, i) => kinds[side][i],
    groundAt: (side, i, distance) => ({ drag: 1.6, speedDrag: 0.16, depth: grassy(i, distance) }),
    roughAt: (side, i, distance) => 0.6 * grassy(i, distance),
    wallNormal: null,
  };
}
