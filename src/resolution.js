const SLOW_FRAME = 1 / 48; // tätä hitaampi keskiarvo pienentää kuvaa
const SAMPLE_FRAMES = 40;
const LONGEST_FRAME = 0.1; // pidemmät tauot ovat välilehden vaihtoja, eivät hitautta
const STEP = 0.1;
const LOWEST = 0.6;

/**
 * Pienentää piirtotarkkuutta, kunnes peli pysyy sujuvana.
 * Tarkkuutta ei nosteta takaisin, jottei kuva ala vaihdella edestakaisin.
 */
export function createResolutionControl(highest, apply) {
  let scale = highest;
  let total = 0;
  let frames = 0;
  apply(scale);

  return (dt) => {
    if (dt <= 0 || dt >= LONGEST_FRAME) return;
    total += dt;
    if (++frames < SAMPLE_FRAMES) return;
    const average = total / frames;
    total = frames = 0;
    if (average > SLOW_FRAME && scale > LOWEST) {
      scale = Math.max(scale - STEP, LOWEST);
      apply(scale);
    }
  };
}
