import { roundCorners } from './corners.js';
import { jumpsAt, layTrack } from './jumps.js';

/**
 * Motocrossradan muoto: rinteen korkeus, radan linja, hyppyrit, vallit ja urat. Vain laskentaa, joten ajomalli, maisema
 * ja testit käyttävät samoja korkeuksia. Yksiköt ovat metrejä.
 */
const HILLS = [
  { x: 258, z: -266, height: 31, wide: [60, 62] }, // rinne, jonka päältä rata laskee
  { x: 118, z: -238, height: 9, wide: [46, 44] },
  { x: 95, z: 190, height: 7, wide: [120, 46] },
  { x: -120, z: -60, height: 15, wide: [52, 130] }, // metsäinen kumpu lähtösuoran takana
  { x: 160, z: -430, height: 34, wide: [260, 70] }, // taustan harjanteet radan ulkopuolella
  { x: 470, z: -120, height: 38, wide: [80, 240] },
  { x: 260, z: 330, height: 30, wide: [240, 70] },
  { x: -300, z: 120, height: 34, wide: [90, 260] },
];
/** Radan keskilinja kulmina [x, z, säde]. Lähtösuora vie pohjoiseen, ja kierros palaa sille etelästä. */
export const MOTO_POINTS = roundCorners([
  [0, 0], [0, -148, 21], [48, -162, 19], [58, -44, 17], [96, -32, 17], [104, -190, 21], [152, -204, 19], [156, -104, 21],
  [204, -92, 22], [214, -232, 23], [272, -238, 24], [284, -60, 34], [262, 36, 30], [150, 44, 21], [138, 92, 20], [0, 98, 24],
]);
/** Maan sävyt: kostea ja kuiva savi, hiekka, kivet ja nurmi. */
export const MOTO_EARTH = {
  wet: 0x432d1d, clay: 0x6f4d35, dry: 0xa07b56, sand: 0xc4a06c, stone: 0x8d857a, turf: 0x5f6e30, straw: 0xa3935a, dust: 0xa98763,
};
const SMOOTHING = 7; // näytepistettä; rata tasoittaa maaston pikkumuodot

/** Radan puolikas leveys, reuna, josta pehmeä maa alkaa työntää takaisin, ja kohta, josta ei pääse läpi (m). */
export const LANE = { half: 4.6, soft: 6.6, hard: 8.8, terrain: 14 };

/** Varikko sisäkentällä: keskipiste ja ulottuvuus (m). Maa on tallattu paljaaksi. */
export const YARD = { x: 64, z: 28, wide: [44, 44] };

const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/** Maaston korkeus ilman rataa. */
export function motoHeight(x, z) {
  let height = 0;
  for (const { x: px, z: pz, height: top, wide } of HILLS) {
    const [a, b] = [(x - px) / wide[0], (z - pz) / wide[1]];
    const far = a * a + b * b;
    if (far < 32) height += top * Math.exp(-far / 2); // kauempana kumpu nostaa maata alle millimetrin tuhannesosan
  }
  return height + 0.7 * Math.sin(x * 0.041 + 0.9 * Math.sin(z * 0.023)) * Math.sin(z * 0.035 + 1.1) + 0.28 * Math.sin(x * 0.11 + z * 0.07);
}

/**
 * Hyppyrit (jumps.js) ajojärjestyksessä. Alastulot ovat nousuja loivempia ja kaksoishypyn välissä on ajettava laakso,
 * joten jokaisesta pääsee yli millä vauhdilla tahansa.
 */
export const JUMPS = [
  { at: 217, kind: 'table', height: 2.1, up: 9, flat: 13, down: 15 },
  { at: 366, kind: 'double', height: 1.9, up: 8, gap: 11, dip: 0.25, down: 13 },
  { at: 412, kind: 'steps', height: 1.4, up: 7, flat: 6, rise: 5, top: 2.9, deck: 5, down: 17 },
  { at: 551, kind: 'kicker', height: 1.2, up: 7, flat: 2, down: 14 },
  { at: 698, kind: 'kicker', height: 1.1, up: 7, flat: 3, down: 12 },
  { at: 864, kind: 'kicker', height: 1.1, up: 7, flat: 2, down: 18 },
  { at: 1124, kind: 'whoops', height: 0.62, up: 6, count: 10 },
  // Rytmiosuus: matalia ja korkeita kumpuja vuorotellen
  { at: 1273, kind: 'kicker', height: 0.95, up: 5, flat: 0.6, down: 6 },
  { at: 1285, kind: 'kicker', height: 1.25, up: 5.6, flat: 0.8, down: 6.6 },
  { at: 1298.4, kind: 'kicker', height: 0.95, up: 5, flat: 0.6, down: 6 },
  { at: 1310.4, kind: 'kicker', height: 1.25, up: 5.6, flat: 0.8, down: 6.6 },
  { at: 1323.8, kind: 'kicker', height: 0.95, up: 5, flat: 0.6, down: 6 },
  { at: 1335.8, kind: 'kicker', height: 1.25, up: 5.6, flat: 0.8, down: 8 },
  // Maalihyppy
  { at: 1411, kind: 'table', height: 2.4, up: 10, flat: 15, down: 18 },
];

/** Osuudet, joilla on oma maansa: syvä hiekka ja kasteltu savi (m lähdöstä). */
export const SAND = [[942, 1112]];
export const WET = [[118, 205], [286, 362], [470, 540], [596, 668], [1190, 1266], [1356, 1406]];

const within = (ranges, along, soft) => ranges.reduce((most, [from, to]) => Math.max(most, Math.min(smooth(along, from - soft, from + soft), 1 - smooth(along, to - soft, to + soft))), 0);

const BERM = 1.75; // vallin korkeus tiukassa mutkassa (m)
const EASE = 5; // vallin nousun ja laskun puolikas pituus (näytepisteitä)

/**
 * Asettaa radan rinteeseen ja laskee näytepisteille vallit ja maan laadun: berm on vallin korkeus (plus oikealla), sand
 * hiekan ja wet kosteuden osuus 0…1 ja worn urien syvyys 0…1.
 */
export function layOnMoto(track) {
  layTrack(track, motoHeight, JUMPS, SMOOTHING);
  const { samples, length } = track;
  const count = samples.length;
  const spacing = length / count;
  const at = (i) => samples[((i % count) + count) % count];
  const bends = samples.map((_, i) => {
    const [a, b] = [at(i - 4).tangent, at(i + 4).tangent];
    return (a.x * b.z - a.z * b.x) / (8 * spacing); // plus kaartaa oikealle
  });
  samples.forEach((sample, i) => {
    let bend = 0;
    for (let j = -EASE; j <= EASE; j++) bend += bends[(i + j + count) % count] / (2 * EASE + 1);
    const along = i * spacing;
    sample.bend = bend;
    sample.berm = -BERM * clamp(bend * 19, -1.1, 1.1); // valli on mutkan ulkoreunalla
    sample.sand = within(SAND, along, 7);
    sample.wet = within(WET, along, 6) * (1 - sample.sand);
    sample.worn = clamp(0.3 + 0.8 * Math.abs(bend) * 19 + 1.2 * Math.max(sample.grade, 0) + 0.45 * sample.sand, 0, 1);
  });
}

/** Vallin muoto: kovera seinä, jonka harja on radan reunan ulkopuolella. */
function bermHeight(u, berm) {
  const out = u * Math.sign(berm);
  if (out <= 0.6) return 0;
  const wall = clamp((out - 0.6) / 5.4, 0, 1);
  return Math.abs(berm) * (wall ** 2 * (1 - 0.16 * smooth(out, 5.2, 6))) * (1 - smooth(out, 6.3, 10.2));
}

/** Kuoppainen maa radan ulkopuolella (m). */
export const clodHeight = (x, z) => 0.1 * Math.sin(x * 0.63 + 1.4 * Math.sin(z * 0.31)) * Math.sin(z * 0.51 + 0.7 * Math.sin(x * 0.22)) + 0.05 * Math.sin((x * 0.9 + z) * 0.83);

let lately = { along: null, jump: 0 };

/**
 * Maan pinnan korkeus radan lähellä ilman uria. y ei kelpaa hyppyreihin, sillä näytepisteiden väli on niille liian
 * harva: korkeus lasketaan suoraan matkasta spot.along.
 */
export function earthHeight(x, z, y, base, u, { along, berm }) {
  const { half, terrain } = LANE;
  const away = Math.abs(u);
  if (along !== lately.along) lately = { along, jump: jumpsAt(JUMPS, along) }; // radan rivi lasketaan kerran
  const { jump } = lately;
  const wall = berm ? bermHeight(u, berm) : 0;
  if (away < half - 0.6) return base + jump + wall;
  const beside = base + jump * (1 - smooth(away, half + 0.5, half + 4.2)) + wall;
  // Koneen reunaan työntämä irtomaa
  const rim = 0.24 * smooth(away, half - 0.6, half + 0.7) * (1 - smooth(away, half + 1, half + 3.4));
  const near = beside + rim + clodHeight(x, z) * smooth(away, half, half + 2);
  const blend = smooth(away, half + 2.4, terrain);
  return blend > 0 ? near + (motoHeight(x, z) + 0.06 + clodHeight(x, z) - near) * blend : near;
}

/** Ajourat: paikka keskeltä (m), leveys ja osuus syvyydestä. */
const RUTS = [[-2.7, 0.2, 0.75], [-1.5, 0.17, 0.95], [-0.45, 0.21, 0.7], [0.75, 0.19, 1], [1.9, 0.17, 0.8], [3.0, 0.21, 0.65]];
const RUT_DEPTH = 0.17;

/** Urien syvyys (m) kohdassa u. Urat vaeltavat, ja mutkassa ne kerääntyvät vallin juureen. */
export function rutAt(u, { along, berm }, { worn = 0.3, sand = 0 }) {
  if (Math.abs(u) > LANE.half + 0.4) return 0;
  const pull = clamp(berm / BERM, -1, 1);
  let depth = 0;
  RUTS.forEach(([middle, wide, share], n) => {
    const wander = 0.32 * Math.sin(along * 0.047 * (1 + n * 0.13) + n * 2.1) + 0.16 * Math.sin(along * 0.139 + n * 4.3);
    const off = (u - middle * (1 - 0.35 * Math.abs(pull)) - wander - pull * 1.5) / (wide * (1 + 0.5 * sand));
    if (Math.abs(off) > 3) return;
    const alive = 0.55 + 0.45 * Math.sin(along * 0.083 + n * 1.7); // ura syvenee ja katoaa välillä
    depth += share * alive * (Math.exp(-off * off * 1.1) - 0.42 * Math.exp(-((Math.abs(off) - 1.75) ** 2) * 2.6));
  });
  return -RUT_DEPTH * worn * depth * (1 - smooth(Math.abs(u), LANE.half - 0.6, LANE.half + 0.4));
}

/** Pinta radalla ja sen vieressä: powder on upottava maa (hiekka tai reunan irtomaa) ja ice liukas märkä savi 0…1. */
export function motoSurface(x, z, u, index, { sand, wet }) {
  const off = smooth(Math.abs(u), LANE.half + 0.4, LANE.hard - 0.6);
  return { powder: Math.max(sand, 0.8 * off), ice: 0.4 * wet * (1 - off) };
}
