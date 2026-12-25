/**
 * Surffikentän aalto. Sama lasku antaa ajomallille veden korkeuden (surfGround.js) ja piirrolle aallon pinnan
 * (surfSea.js), joten lauta kulkee aina siinä, missä vesi näkyy.
 *
 * Aalto kiertää saaren riuttaa. Se riippuu vain kahdesta luvusta: kohdasta radalla (along, m lähdöstä) ja siitä, missä
 * aalto juuri murtuu (front). Kellonaika ei vaikuta siihen, joten uusinta näyttää saman aallon. Murtumiskohdan edellä on
 * ehjä seinämä, heti sen takana putki ja putken takana kuohu:
 *
 *   e = front - along:   e < 0 seinämä  |  0 < e < tube putki  |  e > tube kuohu, joka laantuu
 *
 * Poikkisuunnassa w on matka aallon juuresta merelle päin (m). u on matka radan keskilinjasta, w = u + FOOT.
 */
export const FOOT = 4.2; // aallon juuri on näin kaukana keskilinjasta rannan puolella (m)

/** Osuudet: kohta (m), aallon korkeus (m), putken pituus (m) ja murtumisen vauhti (m/s). Välit liukuvat pehmeästi. */
export const SETS = [
  { at: 0, height: 4.8, tube: 3, pace: 11 },
  { at: 60, height: 4.7, tube: 3, pace: 11.6 },
  { at: 150, height: 4.2, tube: 4, pace: 12.2 },
  { at: 238, height: 4.3, tube: 4, pace: 12.2 },
  { at: 268, height: 4.9, tube: 16, pace: 12.4 },
  { at: 352, height: 4.8, tube: 16, pace: 12.4 },
  { at: 384, height: 4.0, tube: 3, pace: 12 },
  { at: 470, height: 3.6, tube: 2.5, pace: 11.8 },
  { at: 640, height: 3.5, tube: 2.5, pace: 11.6 },
  { at: 690, height: 2.3, tube: 0, pace: 10.4 },
  { at: 800, height: 2.4, tube: 0, pace: 10.6 },
  { at: 868, height: 4.4, tube: 3, pace: 12 },
  { at: 948, height: 5.6, tube: 5, pace: 12.6 },
  { at: 984, height: 6.4, tube: 18, pace: 12.8 },
  { at: 1100, height: 6.4, tube: 18, pace: 12.8 },
  { at: 1140, height: 5.4, tube: 4, pace: 12 },
];

/** Hyppyreunat: riutan heittämä poikittainen aalto, joka nousee loivasti ja putoaa jyrkästi. */
export const KICKS = [
  { at: 196, height: 1.1, length: 10 },
  { at: 500, height: 1.25, length: 10 },
  { at: 562, height: 1.45, length: 11 },
  { at: 624, height: 1.25, length: 10 },
  { at: 894, height: 1.5, length: 11 },
];
const DROP = 3.6; // m; reunan jälkeinen lasku

/** Kuohu, johon edellinen aalto on jo murtunut: seinämän yläosasta pääsee ohi puhtaasti, alhaalla vauhti hidastuu. */
export const PATCHES = [{ from: 404, to: 452 }, { from: 834, to: 862 }];

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
export const smooth = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, part) => a + (b - a) * part;

const THICK = 0.15; // huulen paksuus harjalla korkeuteen verrattuna
const DIP = 0.06; // juuren kuoppa korkeuteen verrattuna
const WALL = 0.92; // putken seinä lasketaan korkeuskarttana tähän osuuteen ellipsin leveydestä
const WALL_ANGLE = -Math.acos(WALL); // sama kohta ellipsin kulmana
const DEG = Math.PI / 180;
const CREST_ANGLE = 78 * DEG; // huulen ulkopinta liittyy takarinteeseen tässä kulmassa

/** Aallon muoto radan ympäri. length on radan pituus (m). */
export function createWave(length) {
  const wrap = (value) => value - Math.floor(value / length) * length;
  /** Lyhin matka radalla välillä -length/2…length/2. */
  const between = (value) => wrap(value + length / 2) - length / 2;

  // Osuudet taulukoihin metrin välein, jotta sarakkeen lasku on kevyt.
  const count = Math.ceil(length);
  const [heights, tubes, paces] = ['height', 'tube', 'pace'].map((name) => {
    const values = new Float32Array(count + 1);
    for (let i = 0; i <= count; i++) {
      const at = Math.min(i, length) % length;
      let n = SETS.length - 1;
      while (SETS[n].at > at) n--;
      const [from, to] = [SETS[n], SETS[(n + 1) % SETS.length]];
      const end = to.at > from.at ? to.at : length;
      values[i] = mix(from[name], to[name], smooth(at, from.at, end));
    }
    return values;
  });
  const read = (values, along) => {
    const at = wrap(along);
    const i = Math.min(Math.floor(at), count - 1);
    return mix(values[i], values[i + 1], at - i);
  };

  function kickAt(along) {
    for (const { at, height, length: rise } of KICKS) {
      const x = between(along - at);
      if (x <= 0 || x >= rise + DROP) continue;
      if (x < rise) return height * (x / rise) ** 1.7;
      return height * (1 - smooth(x, rise, rise + DROP));
    }
    return 0;
  }
  function patchAt(along) {
    for (const { from, to } of PATCHES) {
      const x = between(along - from);
      if (x > -8 && x < to - from + 14) return smooth(x, -4, 6) * (1 - smooth(x, to - from - 4, to - from + 14));
    }
    return 0;
  }

  /** Kaartumaton, ehjä aalto. */
  function bare({ crest, wide, dip }, w) {
    const hollow = -dip * Math.exp(-(((w - 0.6) / 3.4) ** 2)); // aalto imee veden juurestaan
    if (w <= 0) return hollow;
    if (w < wide) return hollow + crest * smooth((w / wide) ** 1.35, 0, 1);
    return hollow + crest * Math.exp(-(((w - wide) / (6.5 + crest * 1.3)) ** 2));
  }
  /** Kuohu, hyppyreuna ja rikkoutunut vesi muun pinnan päälle. */
  function finish({ wide, foam, bore, kick, patch }, w, y) {
    if (foam > 0) y = mix(y, bore * smooth(w, -3.2, 1.6) * (1 - 0.35 * smooth(w, 3, 12)) * (1 - smooth(w, 10, 26)), foam);
    if (kick > 0) y += kick * smooth(w, -7, -3) * (1 - smooth(w, 0.62 * wide, 1.05 * wide));
    if (patch > 0) y += 0.55 * patch * smooth(w, -8, -3.5) * (1 - smooth(w, 0.8, 3.4));
    return y;
  }

  const wave = {
    length,
    wrap,
    between,
    paceAt: (along) => read(paces, along),
    tubeLengthAt: (along) => read(tubes, along),
    heightOf: (along) => read(heights, along),

    /**
     * Aallon poikkileikkauksen luvut yhdessä kohdassa. Sama olio voidaan antaa uudelleen (into), jolloin muistia ei varata.
     *   crest  korkeus ja wide seinämän leveys (m), curl 0…1 kuinka paljon huuli kaartuu, tip huulen kärjen kulma (rad)
     *   foam   0…1 onko poikkileikkaus jo kuohua, bore kuohun korkeus (m)
     */
    columnAt(along, front, into = {}) {
      const e = between(front - along);
      const tube = read(tubes, along);
      const far = e < 0 ? smooth(-e, 38, 170) : smooth(e, 46, 150);
      const crest = read(heights, along) * (1 - 0.80 * far);
      const near = smooth(-e, 4, 40);
      into.e = e;
      into.tube = tube;
      into.crest = crest;
      into.wide = 0.95 * crest + 1.7 + 2.6 * near + 11 * far;
      into.foam = smooth(e, tube, tube + 4.5) * (1 - smooth(e, 55, 130));
      into.curl = smooth(e, -4.5, 1.5) * (1 - into.foam) * clamp(tube / 3, 0, 1) * (1 - smooth(e, 30, 40));
      into.tip = DEG * mix(84, 214, smooth(e, -2.5, 4.5));
      into.bore = crest * (0.24 + 0.36 * Math.exp(-Math.max(e - tube, 0) / 24));
      into.kick = kickAt(along);
      into.patch = patchAt(along) * (1 - into.foam);
      into.dip = DIP * crest * (1 - 0.7 * far);
      // Putken poikkileikkaus on ellipsi
      into.high = (crest * (1 - THICK) + into.dip) / 2;
      into.deep = into.high * 1.28;
      into.middle = 0.94 * into.wide - into.deep; // keskipiste juuresta merelle päin
      return into;
    },

    /** Ajettavan pinnan korkeus (m) kohdassa w: huulen alla se on seinämä, ei huuli. */
    surface(column, w) {
      const { crest, curl, dip, high, deep, middle } = column;
      let y = bare(column, w);
      if (curl > 0) {
        const x = (w - middle) / deep;
        let inside;
        if (x <= 0) inside = -dip * smooth(w, middle - deep * 1.7 - 2, middle - 0.3 * deep);
        else if (x < WALL) inside = -dip + high * (1 - Math.sqrt(1 - x * x));
        else inside = Math.min(-dip + high * (1 + Math.sin(WALL_ANGLE)) + (x - WALL) * deep * 1.85, crest);
        y = mix(y, inside, curl);
      }
      return finish(column, w, y);
    },

    /**
     * Seinämän yläpuoli piirtoa varten: huulen sisäpinta (t 0…1), kärki ja ulkopinta takaisin harjalle (t 1…2).
     * Kirjoittaa kohdan [w, y] taulukkoon out. Kun huuli ei ole kaartunut, sama viiva kulkee ehjän harjan yli.
     */
    lip(column, t, out) {
      const { crest, wide, curl, tip, dip, high, deep, middle } = column;
      const inner = t <= 1;
      const angle = inner ? mix(WALL_ANGLE, tip, t) : mix(tip, CREST_ANGLE, t - 1);
      const fall = smooth(angle, 90 * DEG, 200 * DEG);
      // Huuli lentää eteenpäin, joten sen kaari on seinämän puolta leveämpi.
      const reach = deep * (1 + 0.24 * fall);
      const thick = inner ? 0 : THICK * crest * smooth(t, 1, 1.4) * (1 - 0.5 * fall);
      let w = middle + (reach + thick) * Math.cos(angle);
      let y = high - dip + (high + thick) * Math.sin(angle);
      // Ehjä harja: samat pisteet pinnan päällä. Seinämän loppu ja harjan yli takarinteen alkuun.
      const flat = inner ? mix(wave.wallOf(column), wide, t) : mix(wide, wide + 0.9, t - 1);
      const level = bare(column, flat);
      w = mix(flat, w, curl);
      y = mix(level, y, curl);
      out[0] = w;
      out[1] = finish(column, w, y);
      return out;
    },

    /** Aallon takarinne huulen takana kohdassa lip(2) + x (m). */
    back(column, x, out) {
      const { crest, wide, middle, deep, curl } = column;
      const w = mix(wide + 0.9, middle + (deep + THICK * crest) * Math.cos(CREST_ANGLE), curl) + x;
      const y = mix(bare(column, wide + 0.9 + x), crest * Math.exp(-((x / (7.5 + crest * 1.3)) ** 2)), curl);
      out[0] = w;
      out[1] = finish(column, w, y);
      return out;
    },

    /** Mihin asti seinämä on korkeuskartta: siitä alkaa huuli. */
    wallOf: ({ middle, deep }) => middle + WALL * deep,

    /** Kuinka syvällä putkessa kohta on: 0 ulkona, 1 kokonaan huulen alla. */
    tubeAt(column, w, y) {
      const { curl, e, tube, middle, deep, high, tip } = column;
      if (tube < 6 || curl < 0.5) return 0;
      const roofed = smooth(tip, 140 * DEG, 190 * DEG) * smooth(e, 0.5, 2.5) * (1 - smooth(e, tube, tube + 3));
      const inside = smooth(w, middle - deep * 1.5, middle - deep * 0.9) * (1 - smooth(y, high * 1.5, high * 2));
      return roofed * inside;
    },

    /** Kuohu ajettavan kohdan ympärillä 0…1: hidastaa ja horjuttaa lautaa. */
    foamAt: ({ foam, patch }, w) => Math.max(foam, 0.85 * patch * smooth(w, -8, -4) * (1 - smooth(w, 1.4, 3.2))),
  };
  return wave;
}
