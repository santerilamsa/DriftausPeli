/**
 * Hyppyreiden muodot ja radan asettaminen maastoon. Sama laskenta käy jokaiselle kentälle, jolla hypätään: kenttä antaa
 * hyppyrit ja maaston korkeuden. Vain laskentaa, joten ajomalli, maisema ja testit käyttävät samoja korkeuksia.
 *
 * at on hyppyrin alku (m lähdöstä) ja up nousun pituus. Nousu on kovera, joten jyrkin kohta on huulella ja ajoneuvo
 * lähtee ilmaan. Muodot:
 *   table, kicker  flat on pöydän ja down alastulon pituus
 *   double         kaksi kumpua, joiden välissä (gap) on laakso; dip on laakson korkeus kummun korkeudesta 0…1
 *   steps          nousu, tasanne (flat) ja sen takana ylempi porras: rise on sen nousu, top korkeus ja deck pituus
 *   whoops         count aaltoa, joiden pituus on up
 */
const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Hyppyrin korkeus matkan d (m) kohdalla sen alusta. */
export function jumpShape({ kind, height, up, flat = 0, down, count = 1, gap = 0, dip = 0, rise = 0, top = 0, deck = 0 }, d) {
  if (kind === 'whoops') {
    const wave = up;
    if (d <= 0 || d >= wave * count) return 0;
    const ends = smooth(d, 0, wave * 0.8) * smooth(wave * count - d, 0, wave * 0.8);
    return height * 0.5 * (1 - Math.cos((2 * Math.PI * d) / wave)) * ends;
  }
  if (d <= 0) return 0;
  if (d < up) {
    // Kovera kaari, jonka viimeinen kolmannes on suora ramppi
    const t = d / up;
    const bend = 0.6;
    const full = 1 - bend / 2;
    return (height * (t < bend ? (t * t) / (2 * bend) : t - bend / 2)) / full;
  }
  if (kind === 'double') {
    if (d < up + gap) return height * (1 - (1 - dip) * Math.sin((Math.PI * (d - up)) / gap) ** 2);
    return height * (1 - smooth(d - up - gap, 0, down));
  }
  if (kind === 'steps') {
    if (d < up + flat) return height;
    if (d < up + flat + rise) return height + (top - height) * smooth(d - up - flat, 0, rise);
    return top * (1 - smooth(d - up - flat - rise - deck, 0, down));
  }
  if (d < up + flat) return height;
  return height * (1 - smooth(d - up - flat, 0, down));
}

export const jumpLength = ({ kind, up, flat = 0, down = 0, count = 1, gap = 0, rise = 0, deck = 0 }) => (kind === 'whoops' ? up * count : up + flat + gap + rise + deck + down);

/** Hyppyreiden korkeus matkan along (m) kohdalla. */
export const jumpsAt = (jumps, along) => jumps.reduce((sum, jump) => sum + (along > jump.at && along < jump.at + jumpLength(jump) ? jumpShape(jump, along - jump.at) : 0), 0);

/**
 * Asettaa radan näytepisteille korkeuden ja nousun: maasto tasoitettuna ja hyppyrit sen päällä. smoothing on tasoituksen
 * puolikas näytepisteinä. sample.base on korkeus ilman hyppyrejä: ympäröivä maa on sillä tasolla.
 */
export function layTrack({ samples, length }, landAt, jumps, smoothing) {
  const count = samples.length;
  const spacing = length / count;
  const at = (list, i) => list[((i % count) + count) % count];
  let base = samples.map(({ position }) => landAt(position.x, position.z));
  for (let round = 0; round < 3; round++) {
    base = base.map((_, i) => {
      let sum = 0;
      for (let j = -smoothing; j <= smoothing; j++) sum += at(base, i + j);
      return sum / (2 * smoothing + 1);
    });
  }
  const heights = base.map((height, i) => height + jumpsAt(jumps, i * spacing));
  samples.forEach((sample, i) => {
    sample.base = base[i];
    sample.position.y = heights[i];
    sample.grade = (at(heights, i + 1) - at(heights, i - 1)) / (2 * spacing);
  });
}
