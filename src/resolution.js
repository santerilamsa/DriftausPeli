const SLOW_FRAME = 1 / 48; // tätä hitaampi keskiarvo pienentää kuvaa
const SMOOTH_FRAME = 1 / 54; // vain tätä nopeampi keskiarvo kelpaa kuvan suurentamiseen
const SAMPLE_FRAMES = 40;
const SAMPLE_TIME = 1; // hitaalla koneella ei odoteta kaikkia kuvia
const LONGEST_FRAME = 0.25; // pidemmät tauot ovat välilehden vaihtoja, eivät hitautta
const STEP = 0.1;
const LOWEST = 0.7;
const HIGHEST = 1.5; // tarkemmilla näytöillä eroa ei enää huomaa ajossa
const FIRST_WAIT = 3; // sekuntia sujuvaa ajoa ennen suurentamista
const LONGEST_WAIT = 60;
const LEAST_GAIN = 0.25; // näin suuren osan odotetusta nopeutumisesta pitää toteutua
const FIRST_HOLD = 20; // sekuntia, jonka tarkkuutta ei lasketa turhan laskun jälkeen

/**
 * Pitää piirtotarkkuuden niin suurena kuin peli sujuvana pysyen kestää.
 * Hetkellinen hidastuminen ei jätä kuvaa epätarkaksi, sillä tarkkuus nousee takaisin. Jos suurempi tarkkuus
 * osoittautuu liian raskaaksi, seuraavaa yritystä odotetaan aina kauemmin, jottei kuva vaihtele edestakaisin.
 * Jos pienempi tarkkuus ei nopeuta peliä, hidastus johtuu muusta kuin kuvapisteistä ja tarkkuus palautetaan.
 * limits ovat pelaajan valitseman grafiikkatason rajat (quality.js).
 */
export function createResolutionControl(displayScale, apply, limits = null) {
  const highest = limits?.highest ?? Math.min(displayScale, HIGHEST);
  const lowest = limits?.lowest ?? Math.min(highest, LOWEST);
  let scale = highest;
  let total = 0;
  let frames = 0;
  let smooth = 0; // kuinka kauan peli on ollut sujuva
  let wait = FIRST_WAIT;
  let raised = false; // onko tarkkuutta nostettu viimeisimmän laskun jälkeen
  let lowered = null; // edellinen lasku: tarkkuus ja kuva-aika ennen sitä
  let hold = 0;
  let nextHold = FIRST_HOLD;
  apply(scale);

  function change(next) {
    scale = Math.min(Math.max(next, lowest), highest);
    smooth = 0;
    apply(scale);
  }

  return (dt) => {
    if (dt <= 0 || dt >= LONGEST_FRAME) return;
    total += dt;
    if (++frames < SAMPLE_FRAMES && total < SAMPLE_TIME) return;
    const time = total;
    const average = total / frames;
    total = frames = 0;

    hold -= time;
    if (lowered) {
      const before = lowered;
      lowered = null;
      const expected = 1 - (scale / before.scale) ** 2;
      if (average > SLOW_FRAME && 1 - average / before.average < expected * LEAST_GAIN) {
        hold = nextHold;
        nextHold = Math.min(nextHold * 2, 8 * FIRST_HOLD);
        change(before.scale);
        return;
      }
    }
    if (average > SLOW_FRAME) {
      if (hold > 0) return;
      if (raised) wait = Math.min(wait * 2, LONGEST_WAIT);
      raised = false;
      smooth = 0;
      // Piirtoaika riippuu kuvapisteiden määrästä, joten sopivan koon voi arvioida kerralla.
      if (scale > lowest) {
        lowered = { scale, average };
        change(Math.min(scale - STEP, scale * Math.sqrt(SLOW_FRAME / average)));
      }
      return;
    }
    smooth = average < SMOOTH_FRAME ? smooth + time : 0;
    if (smooth >= wait && scale < highest) {
      raised = true;
      change(scale + STEP);
    }
  };
}
