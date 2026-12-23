/** Osuudet kierroksesta: ramppi ylös pohjoisen penkereelle ja ramppi takaisin pohjalle. */
export const RAMPS = { up: [0.525, 0.64], down: [0.85, 0.96] };

/** Tien puolikas leveys vallin juureen (m): työmaatie on leveä, ramppi kapeampi ja metsän reunan soratie kapein. */
const WIDTH = { pit: 9.8, ramp: 8.6, bench: 7.4 };
const SOFTEN = 26; // leveyden muutoksen puolikas pituus (näytepisteitä)
const TAPER = 9; // valli madaltuu kovan esteen kohdalle näin pitkällä matkalla (näytepisteitä)
/** Kovat esteet vallin tilalla: [puoli, mistä, mihin osuutena kierroksesta, laji]. */
export const HARD = [
  [1, 0.183, 0.2, 'blocks'], [-1, 0.583, 0.602, 'blocks'], [1, 0.36, 0.366, 'boulders'], [-1, 0.459, 0.464, 'boulders'],
  [-1, 0.662, 0.667, 'boulders'], [1, 0.694, 0.7, 'boulders'], [-1, 0.738, 0.743, 'boulders'], [1, 0.776, 0.782, 'boulders'], [-1, 0.818, 0.823, 'boulders'],
  [-1, 0.872, 0.89, 'blocks'], [1, 0.968, 0.985, 'blocks'],
];
/**
 * Maavalli: depth on syvyys, johon auto enintään uppoaa (m), ja muut kentät kuten jääradan lumivallissa (iceRoom.js).
 * Maa on lunta raskaampaa, joten auto jää matalammalle ja hidastuu enemmän.
 */
const BANK = { depth: 2.2, push: 15, drag: 5, hard: 0.8, view: 1.1 };

export function zoneOf(place) {
  const { up, down } = RAMPS;
  if (place < up[0] || place > down[1]) return 'pit';
  return place < up[1] || place > down[0] ? 'ramp' : 'bench';
}

/** Soramontun ajettava tila: leveys vaihtelee, ja reunana on maavalli tai kova este. Kentät kuten tiedostossa room.js; bankAt antaa vallin mitat paikan mukaan. */
export function createQuarryRoom({ samples }) {
  const count = samples.length;
  const wrap = (i) => ((i % count) + count) % count;
  const wanted = samples.map((_, i) => WIDTH[zoneOf(i / count)]);
  const edges = wanted.map((_, i) => {
    let sum = 0;
    for (let j = -SOFTEN; j <= SOFTEN; j++) sum += wanted[wrap(i + j)];
    return sum / (2 * SOFTEN + 1);
  });
  const banks = Object.fromEntries([-1, 1].map((side) => [side, samples.map((_, i) => {
    let share = 1;
    for (const [at, from, to] of HARD) {
      if (at !== side) continue;
      const off = Math.max(from * count - i, i - to * count);
      share = Math.min(share, Math.min(Math.max(off / TAPER, 0), 1));
    }
    return share === 1 ? BANK : { ...BANK, depth: BANK.depth * share, view: 0.2 + (BANK.view - 0.2) * share };
  })]));
  const loose = (side, i, distance) => Math.min(Math.max((distance - edges[i] + 1.7) / 1.7, 0), 1);
  return {
    half: 7,
    edgeAt: (side, i) => edges[i],
    /** Reunaan kertynyt irtosora hidastaa. */
    groundAt: (side, i, distance) => ({ drag: 1.4, speedDrag: 0.08, depth: loose(side, i, distance) }),
    /** Sora tärisyttää aina hieman, reunan irtokivet enemmän. */
    roughAt: (side, i, distance) => 0.14 + 0.5 * loose(side, i, distance),
    wallNormal: null,
    bankAt: (side, i) => banks[side][i],
  };
}
