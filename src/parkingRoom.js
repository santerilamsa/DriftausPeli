const HALL = 8.2; // ajettavan alueen reuna keskilinjasta hallissa (m)
const RAMP = 7.4;
const DECK = 11;
const LOOSE = { hall: 1.4, deck: 3.6 }; // lisätila mutkan ulkoreunalla
const WIDEN = 0.3; // näin jyrkästi reuna voi loitota radasta (m / m)
const SOFTEN = 6; // reunan taitteiden pyöristys (näytepisteitä)
const BEND = 75; // tätä pienemmän kaarresäteen kohta on mutka (m)

/** Osuudet kierroksesta: ramppi ylös ja ramppi alas. Niiden välissä on katto ja muualla halli. */
export const RAMPS = { up: [0.3972, 0.4915], down: [0.8785, 0.9755] };

/** Missä radan osassa näytepiste on: 'hall', 'up', 'deck' tai 'down'. */
export function zoneOf(place) {
  const { up, down } = RAMPS;
  if (place < up[0] || place > down[1]) return 'hall';
  if (place <= up[1]) return 'up';
  return place < down[0] ? 'deck' : 'down';
}

/**
 * Parkkitalon ajettava tila. Betoni on kaikkialla samaa, joten mikään ei hidasta ennen reunaa. Reuna on hallissa ja
 * rampeilla lähellä, katolla kaukana, ja se loittonee mutkien ulkopuolella. Kentät ovat samat kuin tiedostossa room.js.
 */
export function createParkingRoom({ samples }) {
  const count = samples.length;
  const spacing = samples[0].position.distanceTo(samples[1].position);
  const wrap = (i) => ((i % count) + count) % count;
  const bend = samples.map((_, i) => {
    const [a, b] = [samples[wrap(i - 5)].tangent, samples[wrap(i + 5)].tangent];
    return Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z) / (10 * spacing);
  });
  const edges = {};
  const normals = {};
  for (const side of [-1, 1]) {
    const wanted = samples.map((_, i) => {
      const zone = zoneOf(i / count);
      const outside = Math.abs(bend[i]) > 1 / BEND && Math.sign(bend[i]) !== side;
      if (zone === 'hall') return HALL + (outside ? LOOSE.hall : 0);
      return zone === 'deck' ? DECK + (outside ? LOOSE.deck : 0) : RAMP;
    });
    for (const step of [1, -1]) {
      for (let n = 0; n < count * 2; n++) {
        const i = wrap(n * step);
        wanted[i] = Math.min(wanted[i], wanted[wrap(i - step)] + WIDEN * spacing);
      }
    }
    edges[side] = wanted.map((_, i) => {
      let sum = 0;
      for (let j = -SOFTEN; j <= SOFTEN; j++) sum += wanted[wrap(i + j)];
      return sum / (SOFTEN * 2 + 1);
    });
    const place = (i) => {
      const { position, right } = samples[wrap(i)];
      return [position.x + right.x * side * edges[side][wrap(i)], position.z + right.z * side * edges[side][wrap(i)]];
    };
    normals[side] = samples.map((_, i) => {
      const [[ax, az], [bx, bz]] = [place(i - 1), place(i + 1)];
      const length = Math.hypot(bx - ax, bz - az);
      return { x: (side * (bz - az)) / length, z: (side * (ax - bx)) / length };
    });
  }
  return {
    half: 6,
    gate: { height: 2.72, banner: 0.62, columns: 116 }, // maalibanderolli mahtuu kattopalkkien alle
    edgeAt: (side, i) => edges[side][i],
    groundAt: () => ({ drag: 0, speedDrag: 0, depth: 0 }),
    roughAt: () => 0,
    /** Yksikkövektori reunasta radalle päin. */
    wallNormal: (side, i) => normals[side][i],
  };
}
