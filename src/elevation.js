/**
 * Radan korkeudet. Tie nousee ja laskee kulkusuunnassa, mutta on sivusuunnassa vaakasuora:
 * näytepisteen position.y on tien korkeus (m) ja grade nousu matkaa kohti (0,08 = 8 %).
 * Suunnat tangent ja right pysyvät vaakatasossa, joten kaarevuudet ja etäisyydet lasketaan kuten tasaisella radalla.
 */
const EASING = 26; // taitteen pyöristys kumpaankin suuntaan (m)
const SEARCH = 14; // näin monen näytepisteen päästä kohtaa etsitään

/** Korkeus osuudella place (0…1) kierrosta. profile on taitekohdat [osuus, korkeus] nousevassa järjestyksessä. */
function brokenLine(profile, place) {
  const next = profile.findIndex(([at]) => at > place);
  const [b, a] = [profile[next < 0 ? 0 : next], profile[(next < 0 ? profile.length : next) - 1] ?? profile.at(-1)];
  const from = a[0] > place ? a[0] - 1 : a[0];
  const to = b[0] <= place ? b[0] + 1 : b[0];
  return a[1] + ((b[1] - a[1]) * (place - from)) / (to - from);
}

/** Asettaa näytepisteille korkeuden ja nousun. Kaksinkertainen liukuva keskiarvo pyöristää profiilin taitteet, easing (m) kumpaankin suuntaan. */
export function elevate({ samples, length }, profile, easing = EASING) {
  const count = samples.length;
  const reach = Math.round((easing * count) / length);
  let heights = samples.map((_, i) => brokenLine(profile, i / count));
  for (let round = 0; round < 2; round++) {
    let sum = 0;
    for (let i = -reach; i <= reach; i++) sum += heights[(i + count) % count];
    heights = heights.map((_, i) => {
      const mean = sum / (2 * reach + 1);
      sum += heights[(i + reach + 1) % count] - heights[(i - reach + count) % count];
      return mean;
    });
  }
  samples.forEach((sample, i) => {
    sample.position.y = heights[i];
    sample.grade = ((heights[(i + 1) % count] - heights[(i + count - 1) % count]) * count) / (2 * length);
  });
}

/**
 * Pisteen (x, z) kohta radalla näytepisteen from lähellä: { index, part }, part 0…1 kohti seuraavaa pistettä.
 * Kohta muuttuu portaatta myös mutkissa, joten sen mukaan laskettu korkeus ei nyi.
 */
export function stationAt(samples, x, z, from) {
  const count = samples.length;
  const ahead = (i) => {
    const { position, tangent } = samples[((i % count) + count) % count];
    return (x - position.x) * tangent.x + (z - position.z) * tangent.z;
  };
  let index = from;
  let here = ahead(index);
  for (let i = 0; i < SEARCH && here < 0; i++) here = ahead(--index);
  let next = ahead(index + 1);
  for (let i = 0; i < SEARCH && next >= 0; i++) {
    here = next;
    next = ahead(++index + 1);
  }
  const part = here >= 0 && next < 0 ? here / (here - next) : 0;
  return { index: ((index % count) + count) % count, part };
}

/** Tien pinnan korkeus pisteessä (x, z). */
export function heightAt(samples, x, z, from) {
  const { index, part } = stationAt(samples, x, z, from);
  const low = samples[index].position.y;
  return low + (samples[(index + 1) % samples.length].position.y - low) * part;
}
