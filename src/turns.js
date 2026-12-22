const STRAIGHT_RADIUS = 90; // loivempi kaarre on suoraa (m)
const SMALLEST_TURN = (25 * Math.PI) / 180; // pienempi käännös ei ole mutka
const REACH = 3; // kaarevuus lasketaan näin monen näytepisteen päähän kumpaankin suuntaan

/**
 * Radan mutkat ja pisin suora. Mutka on yhtäjaksoinen samaan suuntaan kaartuva osuus:
 * { from, to } ovat sen ensimmäinen ja viimeinen näytepiste, way on 1 oikealle ja -1 vasemmalle
 * ja angle käännöksen suuruus (rad).
 */
export function findTurns({ samples, length }) {
  const count = samples.length;
  const spacing = length / count;
  const bending = samples.map((_, i) => {
    const [a, b] = [samples[(i + count - REACH) % count].tangent, samples[(i + REACH) % count].tangent];
    return Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z) / (2 * REACH * spacing);
  });
  const ways = bending.map((value) => (Math.abs(value) < 1 / STRAIGHT_RADIUS ? 0 : Math.sign(value)));
  const start = ways.findIndex((way, i) => way !== ways.at(i - 1));

  const turns = [];
  let [longestStraight, run] = [0, null];
  for (let n = 0; n <= count; n++) {
    const i = (start + n) % count;
    if (run && (n === count || ways[i] !== run.way)) {
      if (run.way === 0) longestStraight = Math.max(longestStraight, run.steps * spacing);
      else if (run.angle > SMALLEST_TURN) turns.push({ from: run.from, to: (i + count - 1) % count, way: run.way, angle: run.angle });
      run = null;
    }
    run ??= { way: ways[i], from: i, steps: 0, angle: 0 };
    run.steps++;
    run.angle += Math.abs(bending[i]) * spacing;
  }
  return { turns, longestStraight };
}
