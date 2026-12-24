import { roundCorners } from './corners.js';

/**
 * Tunturin muoto: korkeus joka kohdassa ja radan hyppyrit. Vain laskentaa, joten ajomalli, maisema ja testit
 * käyttävät samoja korkeuksia. Yksiköt ovat metrejä.
 */
const PEAKS = [
  { x: 235, z: -440, height: 50, wide: [190, 150] }, // tunturi, jonka laella rata käy
  { x: -330, z: -560, height: 96, wide: [230, 190] }, // taustan tunturit radan ulkopuolella
  { x: 820, z: -420, height: 118, wide: [210, 260] },
  { x: 300, z: -930, height: 105, wide: [330, 190] },
  { x: 700, z: 330, height: 56, wide: [170, 180] },
  { x: -380, z: 260, height: 52, wide: [150, 220] },
];
/** Radan keskilinja kulmina [x, z, säde]: metsän läpi avotunturiin, rinnettä alas järvelle ja laavun kautta takaisin. */
export const FELL_POINTS = roundCorners([
  [0, 0], [0, -150, 60], [78, -215, 42], [28, -300, 46], [95, -395, 62], [215, -420, 150], [352, -398, 58], [402, -298, 44], [312, -232, 36],
  [424, -160, 42], [432, -30, 60], [352, 62, 58], [240, 26, 48], [182, 108, 48], [92, 62, 38], [72, 160, 38], [-14, 168, 42],
]);
const SMOOTHING = 9; // näytepistettä; rata tasoittaa maaston pikkumuodot
/** Järvi ja siihen laskeva puro ovat tasaisia. */
export const LAKE = { x: 402, z: 118, wide: 118, deep: 82, level: -1.2 };

const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Järven rannan etäisyys: alle 1 on jäällä. Ranta polveilee. */
export function lakeAt(x, z) {
  const [dx, dz] = [x - LAKE.x, z - LAKE.z];
  const angle = Math.atan2(dz, dx);
  return Math.hypot(dx / LAKE.wide, dz / LAKE.deep) * (1 + 0.07 * Math.sin(angle * 3 + 0.6) + 0.045 * Math.sin(angle * 7 + 2));
}

/** Maaston korkeus ilman rataa. */
export function fellHeight(x, z) {
  let height = 0;
  for (const { x: px, z: pz, height: top, wide } of PEAKS) height += top * Math.exp(-(((x - px) / wide[0]) ** 2 + ((z - pz) / wide[1]) ** 2) / 2);
  // Loivia kumpuja ja painanteita
  height += 1.9 * Math.sin(x * 0.031 + 0.8 * Math.sin(z * 0.017)) * Math.sin(z * 0.027 + 1.3) + 0.7 * Math.sin(x * 0.083 + z * 0.051);
  const shore = lakeAt(x, z);
  if (shore < 1.6) height += (LAKE.level - height) * smooth(shore, 1.6, 1.02);
  return height;
}

/**
 * Hyppyrit ja kumpareet: kohta (m lähdöstä) ja muoto. up on nousun, flat pöydän ja down alastulon pituus. Nousu on
 * kovera, joten jyrkin kohta (lip) on huulella ja kelkka lähtee ilmaan. Alastulo on nousua loivempi, joten lyhyeksi
 * jäänytkin hyppy päätyy pöydälle ja pitkä hyppy tasaiselle.
 */
export const JUMPS = [
  { at: 58, kind: 'whoops', height: 0.5, up: 9, count: 5 },
  { at: 512, kind: 'table', height: 2.1, up: 15, flat: 14, down: 20 },
  { at: 622, kind: 'kicker', height: 1.5, up: 11, flat: 3, down: 22 },
  { at: 1034, kind: 'table', height: 2.3, up: 12, flat: 9, down: 24 },
  { at: 1296, kind: 'whoops', height: 0.55, up: 10, count: 3 },
  { at: 1704, kind: 'table', height: 2.3, up: 12, flat: 9, down: 24 },
];

/** Hyppyrin korkeus matkan d (m) kohdalla sen alusta. */
export function jumpShape({ kind, height, up, flat = 0, down, count = 1 }, d) {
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
  if (d < up + flat) return height;
  return height * (1 - smooth(d - up - flat, 0, down));
}
export const jumpLength = ({ kind, up, flat = 0, down = 0, count = 1 }) => (kind === 'whoops' ? up * count : up + flat + down);

/** Hyppyreiden korkeus matkan along kohdalla. */
export const jumpHeight = (along) => JUMPS.reduce((sum, jump) => sum + (along > jump.at && along < jump.at + jumpLength(jump) ? jumpShape(jump, along - jump.at) : 0), 0);

/** Asettaa radan näytepisteille korkeuden ja nousun: maasto tasoitettuna ja hyppyrit sen päällä. */
export function layOnFell({ samples, length }) {
  const count = samples.length;
  const spacing = length / count;
  const at = (list, i) => list[((i % count) + count) % count];
  let base = samples.map(({ position }) => fellHeight(position.x, position.z));
  for (let round = 0; round < 3; round++) {
    base = base.map((_, i) => {
      let sum = 0;
      for (let j = -SMOOTHING; j <= SMOOTHING; j++) sum += at(base, i + j);
      return sum / (2 * SMOOTHING + 1);
    });
  }
  const heights = base.map((height, i) => height + jumpHeight(i * spacing));
  samples.forEach((sample, i) => {
    sample.base = base[i]; // korkeus ilman hyppyrejä: ympäröivä maa on tällä tasolla
    sample.position.y = heights[i];
    sample.grade = (at(heights, i + 1) - at(heights, i - 1)) / (2 * spacing);
  });
}

/** Tampatun uran puolikas leveys, irtolumen reuna, josta lumi alkaa työntää takaisin, ja kohta, josta ei pääse läpi (m). */
export const TRAIL = { half: 5.4, soft: 8.2, hard: 11.6, terrain: 17 };

/** Kinosten reunustama rinne: tuuli on kasannut uran molemmin puolin korkeat vallit (0…1). */
export const bankAt = (x, z) => Math.exp(-(((x - 436) / 70) ** 2 + ((z + 78) / 74) ** 2) * 1.2);
const BANK = 2.3; // m

/** Kinosten ja tuulen muodot uran ulkopuolella (m). */
export const driftHeight = (x, z) => 0.16 * Math.sin(x * 0.42 + 1.4 * Math.sin(z * 0.16)) * Math.sin(z * 0.31 + 0.7 * Math.sin(x * 0.12))
  + 0.12 * Math.sin((x * 0.8 + z) * 0.55 + Math.sin(z * 0.23));

/**
 * Lumen pinnan korkeus uran lähellä. y ja base ovat uran korkeus hyppyrin kanssa ja ilman, u matka keskilinjasta.
 * Tampatun uran reunassa on matala valli, hyppyrin kyljet viettävät maahan ja kauempana pinta sulautuu maastoon.
 */
export function snowHeight(x, z, y, base, u) {
  const { half, terrain } = TRAIL;
  const away = Math.abs(u);
  if (away < half - 0.5) return y;
  const beside = base + (y - base) * (1 - smooth(away, half + 0.7, half + 4.6));
  const rim = 0.3 * smooth(away, half - 0.5, half + 0.9) * (1 - 0.45 * smooth(away, half + 1.2, half + 4));
  const near = beside + rim + driftHeight(x, z) * smooth(away, half, half + 3);
  const blend = smooth(away, half + 2, terrain);
  const drift = away > half + 1.6 ? BANK * bankAt(x, z) * smooth(away, half + 1.6, 12.4) * (1 - 0.94 * smooth(away, 13, 21)) * (1 + 0.6 * driftHeight(x, z)) : 0;
  return drift + (blend > 0 ? near + (fellHeight(x, z) + 0.17 + driftHeight(x, z) - near) * blend : near);
}

/** Kuinka paljasta jäätä uralla on (0…1): järvellä tuuli on puhaltanut lumen pois. */
export const iceAt = (x, z) => smooth(lakeAt(x, z), 1.03, 0.94);

/** Pinta uralla ja sen vieressä: powder on irtolumi ja ice paljas jää, kumpikin 0…1. */
export const fellSurface = (x, z, u) => ({ powder: smooth(Math.abs(u), TRAIL.half - 0.6, TRAIL.half + 1.6), ice: iceAt(x, z) });
