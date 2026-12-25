import { COAST_POINTS, COAST_PROFILE } from './coastShape.js';
import { roundCorners } from './corners.js';
import { DESERT_POINTS, DESERT_PROFILE } from './desertShape.js';
import { FELL_POINTS } from './fellShape.js';
import { MOTO_EARTH, MOTO_POINTS } from './motoShape.js';
import { MOUNTAIN_POINTS, MOUNTAIN_PROFILE, TUNNEL } from './mountainPlan.js';
import { PARKING_EASING, PARKING_POINTS, PARKING_PROFILE } from './parkingPlan.js';
import { RAMPS } from './parkingRoom.js';
import { AIRPORT_POINTS } from './airportPlan.js';
import { QUARRY_POINTS, QUARRY_PROFILE } from './quarryShape.js';
import { SURF_POINTS } from './surfShape.js';
import { VILLAGE_POINTS, VILLAGE_PROFILE } from './villageShape.js';

const CITY_CROSSINGS = [0.022, 0.04, 0.084, 0.129, 0.177, 0.238, 0.376, 0.424, 0.468, 0.622, 0.643, 0.693, 0.746, 0.812, 0.831, 0.882, 0.946, 0.985]; // suojatiet osuutena kierroksesta

/**
 * Pelin kentät. points on tien keskilinja ylhäältä katsottuna (x, z) suljettuna lenkkinä,
 * ja theme määrää yön värit, valon ja maiseman. Jos kentällä on myös päivä, day kertoo, mikä siinä
 * on toisin: haze on sumun määrä yöhön verrattuna, sun auringon suunta, valo ja näkyvyys taivaalla
 * ja cover pilvien määrä 0…1. Kun aurinko paistaa suoraan (clear), puut, talot ja rinteet heittävät varjon.
 * Rata ja ennätys ovat molemmissa samat. Sataman ja Kaupungin radat annetaan kulmina [x, z, säde], jotka
 * roundCorners pyöristää.
 */
/** Jääradan lumipilvi: harvemmat mutta isommat ja pitkäikäisemmät pilvet kuin renkaiden savussa (SMOKE tiedostossa smoke.js). */
const SNOW_CLOUD = { most: 84, rate: 10, life: [2.8, 1.6], size: [1.1, 0.6], growth: [5.2, 2.2], rise: [0.5, 0.75], appear: 0.13, fade: 1.35, powder: 0.34 };

/** Soramontun pöly: tiheä pilvi, joka jää pitkäksi vanaksi. Renkaat pöllyttävät hieman myös suoraan ajettaessa. */
const DUST_CLOUD = { most: 88, rate: 9, life: [3.2, 1.6], size: [1.3, 0.6], growth: [4.8, 2.4], rise: [0.4, 0.7], appear: 0.018, fade: 1.2, powder: 0.26, dense: 2, carried: 0.55, tinted: true, near: [2, 5.5] };
/** Soramontun maan värit: tiivistynyt savi, hiekka, pinnan pöly, leikkausten kerrokset, murske ja ruoho. */
const EARTH = {
  clay: 0x6c5138, sand: 0xa68a66, dust: 0xb49872, stone: 0xa39a8b, ochre: 0x9c7446, pale: 0xb79c75, grey: 0x857d74, crushed: 0x8b8780,
  turf: 0x4d5c22, dry: 0x8a7a3c, boulder: 0x9c958a, rubble: 0x9c948a,
};
/** Aavikkotien maan värit: hiekka, kova kuori, vaalea tuulihiekka, sora, vyöryt, kallion kerrokset, tummat valumat ja tukimuuri. */
const DESERT_LAND = {
  sand: 0xb4795a, crust: 0x96604a, pale: 0xcda88a, stone: 0x90705e, scree: 0x8a5a48, rust: 0x95553f, red: 0xb1705a, cream: 0xcba78a, varnish: 0x5e3b31, wall: 0xd2c3aa,
};

/** Lentokentän pinnat: vaalea kiitorata, tummempi rullaustie, betoninen asemataso ja kuiva nurmi. */
const FIELD = { runway: 0x8f8e8c, taxi: 0x74736f, apron: 0xa3a098, grass: 0x857a48, white: 0xe9e8e2, yellow: 0xd8a01c, red: 0xb03a28 };

export const LEVELS = [
  {
    id: 'metsatie',
    name: 'Metsätie',
    description: 'Märkä tie kuusien keskellä. Pitkiä kaarteita, neulansilmä ja mutkasarja.',
    points: [
      [0, 0], [0, -70], [-30, -130], [-100, -150], [-150, -205], [-230, -200],
      [-290, -245], [-365, -235], [-400, -170], [-380, -105], [-315, -80], [-245, -92],
      [-185, -82], [-158, -48], [-183, -14], [-245, -8], [-320, 12], [-388, 65],
      [-392, 145], [-335, 195], [-262, 168], [-202, 190], [-145, 152], [-90, 195],
      [-20, 225], [30, 170], [20, 90],
    ],
    theme: {
      scenery: 'forest',
      lakes: [{ x: 66, z: -62, radius: 46 }, { x: -335, z: 95, radius: 40 }],
      cabins: [[0.12, 1, 21], [0.24, -1, 19], [0.36, 1, 20], [0.43, -1, 19], [0.54, 1, 21], [0.66, 1, 19], [0.78, -1, 20], [0.9, 1, 19]], // osuus kierroksesta, puoli ja etäisyys tiestä
      moose: [0.09, 0.22, 0.39, 0.57, 0.71, 0.93],
      fog: 0x17212b,
      sky: { zenith: 0x060f1d, hills: 1, aurora: 0, city: 0, overcast: 1 },
      ambient: { sky: 0x8495ab, ground: 0x23261f, intensity: 1.7 },
      moonlight: 0.7,
      lamps: 0xdce9ff,
      rain: 0.35,
      road: { asphalt: 0x3d3e40, verge: 0x3b382f, wetness: 1, snow: 0 },
      ground: { color: 0x4a4a35, look: 'litter' },
    },
    /** Pilvinen syyspäivä heti sateen jälkeen. */
    day: {
      fog: 0xb4bec2,
      haze: 0.62,
      sky: { zenith: 0x7f95a6, cloud: 0xdde3e6, shade: 0x82909a, cover: 0.84, hills: 0x39463c },
      sun: { from: [12, 22, 8], color: 0xfff1dc, light: 1.5, glow: 0.3, softness: 5 },
      ambient: { sky: 0xd3dde4, ground: 0x6d6552, intensity: 2.8 },
      rain: 0,
      road: { asphalt: 0x4c4d4e, verge: 0x57503f, wetness: 1, snow: 0 },
      ground: { color: 0x7d7049, look: 'litter' },
      foliage: 'autumn',
    },
  },
  {
    id: 'talvitie',
    name: 'Talvitie',
    description: 'Luminen metsä ja revontulet. Laajoja, nopeita kaarteita järvien rannoilla.',
    points: [
      [0, 0], [0, -80], [40, -145], [35, -225], [-35, -265], [-110, -235],
      [-125, -160], [-185, -115], [-250, -150], [-265, -235], [-335, -290], [-425, -260],
      [-450, -175], [-405, -100], [-325, -70], [-290, 0], [-345, 65], [-350, 150],
      [-280, 205], [-195, 185], [-145, 125], [-75, 115], [-15, 75],
    ],
    theme: {
      scenery: 'winter',
      lakes: [{ x: 64, z: -42, radius: 44 }, { x: -365, z: -185, radius: 62 }],
      cabins: [[0.09, -1, 19], [0.19, 1, 20], [0.29, -1, 19], [0.38, 1, 20], [0.51, 1, 19], [0.63, -1, 20], [0.74, 1, 19], [0.87, -1, 19]],
      moose: [0.06, 0.33, 0.55, 0.78],
      fog: 0x1a2a3d,
      sky: { zenith: 0x071426, hills: 1, aurora: 1, city: 0, overcast: 0.6 },
      ambient: { sky: 0x86a6d6, ground: 0x50607a, intensity: 1.5 },
      moonlight: 1,
      lamps: 0xffe2b8,
      lampPower: 0.45, // valkoinen lumi heijastaa paljon valoa
      road: { asphalt: 0x42454a, verge: 0x8c9aac, wetness: 0.8, snow: 1 },
      ground: { color: 0x9aa5b4, look: 'snow' },
    },
    /** Kirkas pakkaspäivä: matala talviaurinko ja pitkät siniset varjot. */
    day: {
      fog: 0xbfd6ea,
      haze: 0.34,
      sky: { zenith: 0x2a70c4, cloud: 0xf4f6f8, shade: 0xb9c8d8, cover: 0.5, hills: 0x8197ab, patch: [0.09, 0.1, 0.11], grain: [0.45, 1.7] },
      sun: { from: [-17, 7.9, -16], color: 0xffe3c2, light: 6.2, glow: 0.7, softness: 1.5, clear: true },
      smokeShade: 0.62,
      ambient: { sky: 0x9cc2f4, ground: 0xa8b4c4, intensity: 1.45 },
      road: { asphalt: 0x5a5d62, verge: 0xc8d0da, wetness: 0.35, snow: 1 },
      ground: { color: 0xe4e9ef, look: 'snow' },
    },
  },
  {
    id: 'satama',
    name: 'Satama',
    description: 'Hiusneula laiturin päässä, pujottelua konttirivien välissä ja kierto hallin ympäri.',
    points: roundCorners([
      [0, 0], [0, -138, 28], [-56, -138, 28], [-56, -38, 30], // laiturin pää
      [-132, -110, 36], [-196, -62, 36], [-260, -110, 36], [-324, -62, 36], [-380, -106, 34], [-444, -60, 30], // pujottelu
      [-444, 8, 26], [-504, 8, 28], [-504, 102, 28], [-420, 102, 28], [-420, 44, 26], // hallin ympäri
      [-292, 44, 26], [-292, 156, 28], [-236, 156, 28], [-236, 10, 28], [-164, 10, 28], [-164, 156, 28],
      [-72, 156, 28], [-72, 90, 26], [0, 90, 27],
    ]),
    theme: {
      scenery: 'harbour',
      fog: 0x231d1e,
      sky: { zenith: 0x080b14, hills: 0, aurora: 0, city: 1 },
      ambient: { sky: 0x8a90a8, ground: 0x3a2e28, intensity: 2 },
      moonlight: 0.6,
      lamps: 0xffb468,
      road: { asphalt: 0x3a3a3b, verge: 0x3f3f3f, wetness: 1, snow: 0 },
      ground: { color: 0x48474a, look: 'concrete', eastEdge: 36, northEdge: -161 },
      hall: { x: -462, z: 55, scale: 1.25 }, // halli, jonka rata kiertää
    },
    /** Tyyni aamu: matala aurinko nousee usvaisen meren takaa, ja konttirivit heittävät pitkät varjot. */
    day: {
      fog: 0xe2d5c4,
      haze: 0.5,
      sky: { zenith: 0x4a86c2, cloud: 0xfff0dc, shade: 0xa9aebb, cover: 0.52, hills: 0x4d5a64, seaward: [0.707, -0.707], grain: [0.6, 1.5] },
      sun: { from: [7.5, 7.2, -19.5], color: 0xffd6a4, light: 6.2, glow: 0.75, softness: 2.5, clear: true },
      ambient: { sky: 0xb9cbe0, ground: 0x7d7468, intensity: 1.6 },
      smokeShade: 0.7,
      road: { asphalt: 0x58585a, verge: 0x6a6965, wetness: 0.7, snow: 0 },
      ground: { color: 0x77756f, look: 'concrete', eastEdge: 36, northEdge: -161 },
    },
  },
  {
    id: 'kaupunki',
    name: 'Kaupunki',
    description: 'Neonvaloja ja märkiä katuja. Jyrkkiä kadunkulmia, aukion kierto, tunneli ja hiusneula.',
    points: roundCorners([
      [0, 0], [0, -124, 28], [-100, -124, 27], [-100, -228, 28], [-206, -228, 28],
      [-206, -181, 27], [-144, -119, 48], [-144, -50, 48], [-242, -50, 48], [-242, -126, 27], // aukion ympäri
      [-338, -126, 28], [-338, -230, 28], [-438, -230, 30],
      [-438, -96, 36], [-384, -30, 36], [-384, 118, 30], // tunnelin S-mutka
      [-272, 118, 28], [-272, -2, 28], [-215, -2, 28], [-215, 136, 28], // hiusneula
      [-112, 136, 32], [-76, 76, 30], [0, 76, 28],
    ]),
    theme: {
      scenery: 'city',
      tunnel: [0.515, 0.603], // osuus kierroksesta
      square: { x: -193, z: -98, radius: 35.5 }, // aukio, jonka rata kiertää
      offices: [[0.024, 1], [0.121, -1], [0.285, -1], [0.63, 1], [0.777, -1], [0.885, 1]], // punatiiliset toimitalot: osuus kierroksesta ja puoli
      priceBoards: [[0.044, 1], [0.143, -1], [0.612, 1], [0.868, 1]],
      cranes: [[0.09, -1, 2.4], [0.33, -1, 0.7], [0.7, 1, 3.6]], // viimeisenä puomin suunta
      fog: 0x14131c,
      sky: { zenith: 0x05060d, hills: 0, aurora: 0, city: 1, overcast: 1 },
      ambient: { sky: 0x8a86b0, ground: 0x2a2230, intensity: 1.35 },
      moonlight: 0.5,
      lamps: 0xffb85c,
      lampPower: 1.05,
      rain: 0.4,
      road: {
        asphalt: 0x37373b, verge: 0x4a4a4e, wetness: 1, snow: 0, pavement: 0x46464c, coarse: true,
        crossings: CITY_CROSSINGS,
      },
      ground: { color: 0x2c2c32 },
    },
    /** Iltapäivä heti sateen jälkeen: aurinko paistaa pilvien raosta, ja kadut ovat vielä märkiä. */
    day: {
      fog: 0xc3cdd6,
      haze: 0.42,
      sky: { zenith: 0x3f7ab4, cloud: 0xf6f4ef, shade: 0x7f8a98, cover: 0.62, hills: 0x4a535e, seaward: [0, 0] },
      sun: { from: [13, 18, 9], color: 0xffeacb, light: 6.2, glow: 0.65, softness: 1.5, clear: true },
      ambient: { sky: 0xb8c8da, ground: 0x77716a, intensity: 2.15 },
      smokeShade: 0.75,
      rain: 0,
      road: { asphalt: 0x545558, verge: 0x7a7a78, wetness: 1, snow: 0, pavement: 0x7c7a76, crossings: CITY_CROSSINGS },
      ground: { color: 0x5c5b58 },
    },
  },
  {
    id: 'kilparata',
    name: 'Kilparata',
    description: 'Leveä moottorirata valonheittimien alla. Pitkä pääsuora, S-mutkat, hiusneula ja pitkä nopea kaarre.',
    points: roundCorners([
      [0, 0], [0, -262, 36], // pääsuora ja ykkösmutka
      [-112, -198, 42], [-196, -292, 44], [-292, -212, 42], // S-mutkat
      [-455, -212, 23], [-455, -165, 23], // hiusneula
      [-120, -94, 71], [-120, 52, 71], // pitkä kaarre
      [-365, 52, 28], [-365, 154, 56], // kiristyvästä aukeava kaksoismutka
      [-238, 154, 36], [-174, 226, 36], [0, 226, 52], // sikaani ja viimeinen mutka
    ]),
    circuit: {
      width: 15,
      verge: 4.5,
      // Turva-alueet mutkien ulkopuolella ajojärjestyksessä: pinta ja leveys radan reunasta muuriin (m)
      runoffs: [
        { ground: 'tarmac', room: 19 }, // ykkösmutka
        { ground: 'gravel', room: 12 }, { ground: 'gravel', room: 13 }, { ground: 'tarmac', room: 11 }, // S-mutkat
        { ground: 'gravel', room: 19 }, // hiusneula
        { ground: 'tarmac', room: 16 }, // pitkä kaarre
        { ground: 'gravel', room: 15 }, // kaksoismutka
        { ground: 'tarmac', room: 11 }, { ground: 'gravel', room: 11 }, // sikaani
        { ground: 'tarmac', room: 13 }, // viimeinen mutka
      ],
    },
    theme: {
      scenery: 'circuit',
      lakes: [{ x: -196, z: -22, radius: 33 }], // pitkän kaarteen sisällä
      fog: 0x1b2434,
      sky: { zenith: 0x081226, hills: 1, aurora: 0, city: 0.45 },
      ambient: { sky: 0x8d9ab4, ground: 0x2c3028, intensity: 1.6 },
      moonlight: 0.6,
      lamps: 0xf0f4ff,
      lampStyle: 'flood',
      lampPower: 6, // mastot ovat korkealla ja kaukana ajoradasta
      road: { asphalt: 0x3f4043, verge: 0x3f4043, wetness: 0, snow: 0 },
      ground: { color: 0x3f4729, look: 'grass' },
    },
    /** Aurinkoinen kisapäivä: sininen taivas, kumpupilviä ja terävät varjot. */
    day: {
      fog: 0xb0cde6,
      haze: 0.17,
      sky: { zenith: 0x1c62bc, cloud: 0xffffff, shade: 0x9fb0c4, cover: 0.47, grain: [1.9, 1.9], hills: 0x3a5628, patch: [0.045, 0.06, 0.005] },
      sun: { from: [-15, 17.5, 9], color: 0xfff0d6, light: 4.8, glow: 0.8, softness: 1.2, clear: true },
      ambient: { sky: 0xb0ccf0, ground: 0x6a6e4c, intensity: 1.5 },
      road: { asphalt: 0x5b5c5f, verge: 0x5b5c5f, wetness: 0, snow: 0 },
      ground: { color: 0x5c7a33, look: 'grass' },
    },
  },
  {
    id: 'vuoristo',
    name: 'Vuoristo',
    description: 'Solatie kuutamossa. Hiusneuloja, nousuja ja laskuja, tunneli ja näkymä laaksoon.',
    points: MOUNTAIN_POINTS,
    heights: MOUNTAIN_PROFILE,
    echo: TUNNEL, // osuus, jolla äänet kaikuvat
    theme: {
      scenery: 'mountain',
      fog: 0x1a2636,
      sky: { zenith: 0x050c1a, hills: 0, aurora: 0, city: 0 },
      ambient: { sky: 0x8a9cb8, ground: 0x24261f, intensity: 1.95 },
      moonlight: 1.6,
      lamps: 0xffc98c,
      lampPower: 1.1,
      road: { asphalt: 0x414244, verge: 0x45423a, wetness: 0.55, snow: 0 },
      ground: { color: 0x565740, look: 'litter' },
    },
    /** Kirkas syyskesän päivä. Tunnelin valot palavat myös päivällä. */
    day: {
      fog: 0xb5cde0,
      haze: 0.24,
      sky: { zenith: 0x1f66bd, cloud: 0xffffff, shade: 0xa9b8c8, cover: 0.42, hills: null },
      sun: { from: [18, 16.5, -9], color: 0xffedd2, light: 4.6, glow: 0.8, softness: 1.5, clear: true },
      ambient: { sky: 0xb4d0f2, ground: 0x6f6c52, intensity: 1.5 },
      road: { asphalt: 0x5a5b5c, verge: 0x6a6555, wetness: 0, snow: 0 },
      ground: { color: 0x84894f, look: 'litter' },
    },
  },
  {
    id: 'jaarata',
    name: 'Jäärata',
    description: 'Järven jäälle aurattu mutkanauha revontulten alla. Liukas pinta, pitkät luisut ja pehmeät lumivallit.',
    points: roundCorners([
      [0, 0, 82], [-28, -56, 52], [33, -118, 43], [-9, -179, 38],
      [-75, -143, 31], [-101, -214, 28], [-160, -175, 30], [-195, -241, 32], [-263, -194, 48], // tiukka mutkasarja
      [-324, -230, 38], [-367, -158, 41], [-280, -108, 46], [-320, -24, 37], [-221, -8, 46], [-235, 80, 59], [-310, 108, 45], // S-mutkat
      [-284, 180, 73], [-197, 243, 82], [-102, 183, 69], // iso kaarre
      [-80, 122, 58], [-150, 61, 62], [-127, -21, 40], [-58, -21, 32], [-68, 58, 61], [-11, 108, 66],
      [-21, 193, 37], [68, 196, 31], [39, 113, 65], [80, 47, 44],
    ]),
    ice: true,
    /** Pinnan liukkaus: kertoimet auton ajettavuudelle (HANDLING tiedostossa vehicle.js). */
    grip: { frontGrip: 0.62, rearGrip: 0.59, engine: 0.78, brake: 0.55, handbrake: 0.55, slideDrag: 0.48, recovery: 0.55, settling: 0.6 },
    theme: {
      scenery: 'ice',
      fog: 0x142132,
      haze: 0.5,
      sky: { zenith: 0x050a16, hills: 1, aurora: 0, city: 0, ribbons: 1 },
      ambient: { sky: 0x8ea6c8, ground: 0x55657c, intensity: 1.25 },
      moonlight: 3.5,
      moon: { from: [15.1, 12.7, -22.6], color: 0xb6cbea, softness: 1.5 },
      lamps: 0xffb45e,
      lampStyle: 'work',
      lampPower: 0.55,
      smokeShade: 1.5,
      snowCloud: SNOW_CLOUD,
      skidMarks: { color: 0x0a1119, strength: 0.6 },
      ground: { color: 0x93999f },
    },
    /** Raskas pilvitaivas, jonka raosta matala aurinko valaisee lumen sivulta. */
    day: {
      fog: 0x74839a,
      haze: 0.42,
      sky: { zenith: 0x3c485c, cloud: 0x6c7890, shade: 0x38445a, cover: 0.93, hills: 0x47566a, patch: [0.05, 0.06, 0.07], grain: [0.4, 1.5] },
      sun: { from: [-20, 7.2, -7], color: 0xfff0dc, light: 5.4, glow: 0.16, softness: 2.5, clear: true },
      smokeShade: 2,
      snowCloud: SNOW_CLOUD,
      skidMarks: { color: 0x3c5063, strength: 0.75 },
      ambient: { sky: 0xa6b8d2, ground: 0xb4bece, intensity: 1.35 },
      ground: { color: 0xe6ebf1 },
    },
  },
  {
    id: 'tunturi',
    name: 'Tunturi',
    description: 'Moottorikelkkareitti lumisesta metsästä avotunturin laelle, alas järven jäälle ja laavun kautta takaisin. Kumpareita, hyppyreitä ja syvää lunta.',
    points: FELL_POINTS,
    fell: true,
    /** Kentällä ajetaan aina tällä (rides.js), ei pelaajan autolla. */
    ride: 'kelkka',
    theme: {
      scenery: 'fell',
      fog: 0x101d30,
      haze: 0.3,
      sky: { zenith: 0x040914, hills: 1, aurora: 0, city: 0, ribbons: 1 },
      ambient: { sky: 0x7d98c0, ground: 0x46566e, intensity: 1.0 },
      moonlight: 2.9,
      moon: { from: [-16, 10, -14], color: 0xb4caec, softness: 1.5 },
      lamps: 0xffb45e,
      lampPower: 0.5,
      ground: { color: 0xaab2bc },
    },
    /** Kylmä kirkas talvipäivä: aurinko on juuri taivaanrannan yllä ja varjot ovat pitkiä ja sinisiä. */
    day: {
      fog: 0xa9bcd2,
      haze: 0.24,
      sky: { zenith: 0x3f6fa8, cloud: 0xf1e6dc, shade: 0xa3b0c6, cover: 0.3, hills: 0xb4c3d6, patch: [0.05, 0.06, 0.07], grain: [0.4, 1.5] },
      sun: { from: [-21, 6.6, -9], color: 0xffdcb0, light: 5.6, glow: 0.5, softness: 2.5, clear: true },
      ambient: { sky: 0x86aae6, ground: 0x8797b8, intensity: 0.95 },
      ground: { color: 0xeef1f5 },
    },
  },
  {
    id: 'motocross',
    name: 'Motocross',
    description: 'Crossirata luonnonrinteessä: vallikaarteita, pöytä- ja tuplahyppyjä, jyrkkä nousu, syvää hiekkaa, aallokko ja maalihyppy.',
    points: MOTO_POINTS,
    moto: true,
    ride: 'motocross',
    /** Iltakisa: mastovalot rataa pitkin, ja pöly näkyy niiden valokeiloissa. */
    theme: {
      scenery: 'moto',
      view: 900,
      fog: 0x18202c,
      haze: 0.42,
      sky: { zenith: 0x060b18, hills: 0, aurora: 0, city: 0 },
      ambient: { sky: 0x7484a4, ground: 0x4a3c2e, intensity: 0.85 },
      moonlight: 0.7,
      lamps: 0xfff0d6,
      lampPower: 3.4,
      ground: { color: 0x6b4c33 },
      earth: MOTO_EARTH,
      plants: { needles: 2.6, grass: 1.7, bush: 1.8 },
    },
    /** Alkuillan lämmin aurinko lännestä ja korkeat poutapilvet. */
    day: {
      fog: 0xc6c9c4,
      haze: 0.2,
      sky: { zenith: 0x3f7fbe, cloud: 0xfff6e6, shade: 0xa5afba, cover: 0.42, hills: 0x4c5f3c, patch: [0.03, 0.035, 0.0] },
      sun: { from: [-17, 11, 8], color: 0xffe2b6, light: 5.6, glow: 0.5, softness: 2, clear: true },
      ambient: { sky: 0xb4cbe6, ground: 0x937653, intensity: 1.35 },
      ground: { color: 0x8a6546 },
      earth: MOTO_EARTH,
      plants: { needles: 2.9, grass: 2.0, bush: 2.3 },
    },
  },
  {
    id: 'surffi',
    name: 'Riutta',
    description: 'Surffikenttä trooppisen saaren riutalla: jyrkkä lähtö, pitkä seinämä, putki, kuohun ylitys, hyppyreunoja ja lopun iso aalto.',
    points: SURF_POINTS,
    surf: true,
    ride: 'surffi',
    theme: {
      scenery: 'surf',
      view: 2600,
      fog: 0x16263a,
      haze: 0.12,
      sky: { zenith: 0x050a1a, hills: 0, aurora: 0, city: 0 },
      ambient: { sky: 0x6f8fc0, ground: 0x2a3b46, intensity: 0.95 },
      moonlight: 1.5,
      moon: { from: [10, 8.4, -15], color: 0xb4ccf2, softness: 1.5 },
      lamps: 0xfff1d8,
      lampPower: 3,
      ground: { color: 0x8a7a5c },
      sea: { deep: 0x041a2a, body: 0x083c4c, thin: 0x1f7f88, foam: 0xb4c0c6 },
      sand: { dry: 0xa8977a, wet: 0x6f6450 },
      plants: 1,
    },
    day: {
      fog: 0xb9dbe8,
      haze: 0.1,
      sky: { zenith: 0x1f6fc2, cloud: 0xfffaf0, shade: 0xaebfd0, cover: 0.3, hills: null },
      sun: { from: [13, 9.6, -19.5], color: 0xffe9c4, light: 5.2, glow: 0.62, softness: 2, clear: true },
      ambient: { sky: 0xbfe0f4, ground: 0xb7a888, intensity: 1.5 },
      ground: { color: 0xd9c49a },
      sea: { deep: 0x05486c, body: 0x0b8792, thin: 0x4fdcc0, foam: 0xf6fbff },
      sand: { dry: 0xe6d3a8, wet: 0xa78e66 },
      plants: 1,
    },
  },
  {
    id: 'parkkitalo',
    name: 'Parkkitalo',
    description: 'Matala betonihalli, kaartuva ramppi ja avara kattokerros suurkaupungin valojen yllä.',
    points: PARKING_POINTS,
    heights: PARKING_PROFILE,
    easing: PARKING_EASING,
    parking: true,
    echo: [RAMPS.down[1] - 1, RAMPS.up[0] + 0.011], // halli, jonka läpi lähtöpaikka kulkee
    theme: {
      scenery: 'parking',
      fog: 0x24263a,
      haze: 0.34,
      sky: { zenith: 0x0a1630, dusk: { from: [0.94, -0.34], low: 0xc9683c, middle: 0x4c4664 }, city: 1, hills: 0, aurora: 0 },
      ambient: { sky: 0x8a8ea8, ground: 0x38343a, intensity: 1.5 },
      moonlight: 0.55,
      moon: { from: [16, 15, -7], color: 0xb79ac8, softness: 3 },
      lamps: 0xffe0bc,
      lampPower: 0.62,
      ground: { color: 0x6c6964 },
    },
    /** Vaalea kaupunkipäivä: ohut pilviharso ja pehmeä aurinko. Hallin loisteputket palavat myös päivällä. */
    day: {
      fog: 0xb3c6d6,
      haze: 0.2,
      sky: { zenith: 0x4a82ba, cloud: 0xf6f3ee, shade: 0xa9b6c3, cover: 0.46, hills: 0x6d7b88, seaward: [0, 0], grain: [0.7, 1.4] },
      sun: { from: [-13, 13.5, 14], color: 0xfff0d8, light: 3.9, glow: 0.45, softness: 3, clear: true },
      ambient: { sky: 0xc4d4e4, ground: 0x8d877c, intensity: 2.1 },
      smokeShade: 0.8,
      ground: { color: 0x9a968e },
    },
  },
  {
    id: 'rantatie',
    name: 'Rantatie',
    description: 'Vanha rantatie kallion ja meren välissä. Pitkä kaarre lahden ympäri, kalastajakylä ja kaksi hiusneulaa.',
    points: COAST_POINTS,
    heights: COAST_PROFILE,
    coast: true,
    /** Sininen hetki: sinivioletti taivas ja meri, ja oranssit katuvalot värjäävät tien ja kallion. */
    theme: {
      scenery: 'coast',
      view: 4000,
      fog: 0x2c3478,
      haze: 0.3,
      sky: { zenith: 0x0c1450, cloud: 0x7c58a0, shade: 0x1c2262, cover: 0.66, coast: { low: 0x6a52a4, middle: 0x3238a0, from: [-0.8, 0.02, -0.6], glow: 0.25, stars: 0.5 } },
      sea: { deep: 0x0a1448, shallow: 0x1c3a72, foam: 0x6a78b8, sparkle: 0.12 },
      ambient: { sky: 0x6a72d8, ground: 0x2a2648, intensity: 1.5 },
      moonlight: 0.35,
      lamps: 0xff8a1e,
      lampStyle: 'coast',
      lampPower: 4,
      dust: 0x8a7a68,
      road: { asphalt: 0x4c4b49, verge: 0x5c5448, wetness: 0, snow: 0, dashed: true },
      ground: { color: 0x5d6038, look: 'litter' },
      land: { dark: 0x47423e, light: 0x8b847a, lichen: 0x7c7350, turf: 0x3c4a24, dry: 0x6b5a34, pebble: 0x6f6a62, boulder: 0x8d857a },
      plants: { grass: 1.9, bush: 2.0, tree: 2.6 },
    },
    /** Auringonlasku: aurinko paistaa matalalta meren yltä ajosuunnassa, ja varjot ovat pitkiä. */
    day: {
      fog: 0xd99a68,
      haze: 0.2,
      sky: { zenith: 0x5c7fa8, cloud: 0xffbe7c, shade: 0x8d7f8c, cover: 0.8, coast: { low: 0xff8c28, middle: 0xeea468 } },
      sea: { deep: 0x12303e, shallow: 0x3f6a66, foam: 0xf2d9bc, sparkle: 2.2 },
      sun: { from: [-21, 4.6, -15.7], color: 0xffa552, light: 6.8, glow: 0.9, softness: 2, clear: true },
      ambient: { sky: 0xc9bcc0, ground: 0x957c60, intensity: 1.9 },
      smokeShade: 0.75,
      dust: 0xb89a74,
      road: { asphalt: 0x6a655f, verge: 0x85745c, wetness: 0, snow: 0, dashed: true, glare: { from: [-21, 4.6, -15.7], color: 0xe08c46 } },
      ground: { color: 0x7d7a3c, look: 'litter' },
      land: { dark: 0x5f5851, light: 0xa79d90, lichen: 0x8f8050, turf: 0x5f6f2a, dry: 0x927c3c, pebble: 0x968b7c, boulder: 0xa3978a },
      plants: { grass: 1.8, bush: 2.2, tree: 2.6 },
    },
  },
  {
    id: 'soramonttu',
    name: 'Soramonttu',
    description: 'Leveä työmaatie kiertää sorakasoja, ja ramppi vie metsän reunaan. Irtosoraa, pölyä ja pitkiä luisuja.',
    points: QUARRY_POINTS,
    heights: QUARRY_PROFILE,
    quarry: true,
    /** Sora pitää huonommin kuin asfaltti mutta selvästi paremmin kuin jää (HANDLING tiedostossa vehicle.js). */
    grip: { frontGrip: 0.82, rearGrip: 0.79, engine: 0.85, brake: 0.72, handbrake: 0.75, slideDrag: 0.7, recovery: 0.75, settling: 0.8 },
    theme: {
      scenery: 'quarry',
      view: 2600,
      fog: 0x2a231a,
      haze: 0.62,
      sky: { zenith: 0x070a12, hills: 0, aurora: 0, city: 0, overcast: 0.8 },
      ambient: { sky: 0x7a7c86, ground: 0x44372a, intensity: 1.45 },
      moonlight: 0.4,
      lamps: 0xf4f1e6,
      lampPower: 5,
      dust: 0xa38a6a,
      snowCloud: DUST_CLOUD,
      skidMarks: { color: 0x9a7a58, strength: 0.75, rut: true },
      pebbles: 0x8d8173,
      ground: { color: 0x8a6f4e },
      earth: EARTH,
      plants: { needles: 2.9, grass: 1.9, bush: 2.0 },
    },
    /** Matala, lämmin iltapäivän aurinko lounaasta. Penkereellä ajetaan sitä kohti, joten pöly hehkuu vastavalossa. */
    day: {
      fog: 0xd8b88e,
      haze: 0.34,
      sky: { zenith: 0x6d9cc4, cloud: 0xfff0d8, shade: 0xb9ab9c, cover: 0.34, hills: 0x5c6248, patch: [0.05, 0.035, 0.01] },
      sun: { from: [-19, 8.6, 9], color: 0xffdfb4, light: 6.6, glow: 0.55, softness: 2, clear: true },
      ambient: { sky: 0xc3cad2, ground: 0xa07c54, intensity: 1.5 },
      dust: 0xc29a68,
      snowCloud: DUST_CLOUD,
      skidMarks: { color: 0xa0835e, strength: 0.75, rut: true },
      pebbles: 0x94897a,
      ground: { color: 0xa88760 },
      earth: EARTH,
      plants: { needles: 3.0, grass: 2.0, bush: 2.4 },
    },
  },
  {
    id: 'aavikko',
    name: 'Aavikkotie',
    description: 'Vanha maantie hylätyn huoltoaseman ohi punaisten kallioiden väliin. Kaksi hiusneulaa ja mutkainen lasku laaksoon.',
    points: DESERT_POINTS,
    heights: DESERT_PROFILE,
    desert: true,
    /** Valtava oranssi täysikuu nousee lähtösuoran päässä. Tiellä ei ole katuvaloja. */
    theme: {
      scenery: 'desert',
      view: 3400,
      fog: 0x14343a,
      haze: 0.16,
      sky: { zenith: 0x082a35, desert: { horizon: 0x174a50, moon: [-132, 28, 9], color: 0xf08a50, size: 0.14, band: 0xd89a5c, stars: 0.35 } },
      ambient: { sky: 0x6a95a4, ground: 0x54443a, intensity: 1.5 },
      moon: { from: [-24, 11.5, 2.4], color: 0xffcda2, softness: 2 },
      moonlight: 1.25,
      lamps: 0xffa24c,
      lampPower: 0.8,
      dust: 0xa06e54,
      snowCloud: { tone: 0xffc4b4, verge: true },
      skidMarks: { verge: 0.5 },
      road: { asphalt: 0x70767d, verge: 0x96604a, wetness: 0, snow: 0, drift: [0xa06e58, 0xbe8a6c], glare: { from: [-132, 28, 9], color: 0x6a4a38 } },
      ground: { color: 0xa06e54 },
      earth: { dust: 0x9a7058 },
      land: { ...DESERT_LAND, shade: 0.45 },
      plants: { bush: 2.0, grass: 1.7 },
    },
    /** Kirkas keskipäivä: aurinko on korkealla, ja varjot ovat lyhyitä ja teräviä. */
    day: {
      fog: 0xb4c9da,
      haze: 0.11,
      sky: { zenith: 0x2a68b0, cloud: 0xffffff, shade: 0xb9c3d2, cover: 0.62, desert: { horizon: 0xb2cde2 } },
      sun: { from: [13, 23, 12], color: 0xfff3df, light: 5.6, glow: 0.5, softness: 0.8, clear: true },
      ambient: { sky: 0xb4cbe6, ground: 0xa88068, intensity: 1.8 },
      dust: 0xbd8262,
      snowCloud: { verge: true },
      skidMarks: { verge: 0.5 },
      road: { asphalt: 0x8d8984, verge: 0x96604a, wetness: 0, snow: 0, drift: [0xa06e58, 0xbe8a6c] },
      ground: { color: 0xb4795a },
      earth: { dust: 0xb28a70 },
      land: { ...DESERT_LAND, shade: 0.62 },
      plants: { bush: 2.0, grass: 1.7 },
    },
  },
  {
    id: 'kyla',
    name: 'Japanilainen kylä',
    description: 'Vuoren hiusneulat, pengerretyt pellot ja kapea kylän katu paperilyhtyjen alla.',
    points: VILLAGE_POINTS,
    heights: VILLAGE_PROFILE,
    village: true,
    /** Sateinen yö: syvä sininen taivas ja oranssit lyhdyt. */
    theme: {
      scenery: 'village',
      view: 1500,
      fog: 0x123048,
      haze: 0.72,
      sky: { zenith: 0x06121f, hills: 1, aurora: 0, city: 0, overcast: 0.86 },
      ambient: { sky: 0x3f78b0, ground: 0x1c2a38, intensity: 1.35 },
      moonlight: 0.4,
      rain: 0.4,
      lamps: 0xff8a3c,
      lampPower: 0.42,
      road: { asphalt: 0x4a4a4b, verge: 0x56503f, wetness: 0.85 },
      ground: { color: 0x5a5536 },
      plants: { bush: 2.0, blossom: 0.95 },
    },
    /** Kirkas kevätpäivä: sininen taivas, kumpupilviä ja terävät varjot. */
    day: {
      fog: 0xaecbe6,
      haze: 0.15,
      rain: 0,
      sky: { zenith: 0x2468b8, cloud: 0xffffff, shade: 0xb4c2d2, cover: 0.48, hills: 0x3e5a44, patch: [0.03, 0.03, 0.0] },
      sun: { from: [-14, 17, -13], color: 0xfff1d8, light: 6.2, glow: 0.35, softness: 1.5, clear: true },
      ambient: { sky: 0xb4cdea, ground: 0x94845f, intensity: 1.75 },
      road: { asphalt: 0x77756f, verge: 0x857a5c, wetness: 0 },
      ground: { color: 0x7d7a4a },
      plants: { bush: 2.5, blossom: 1.15 },
    },
  },
  {
    id: 'lentokentta',
    name: 'Lentokenttä',
    description: 'Leveä kiitorata, rullaustiet ja asemataso hallien ja koneiden välissä. Pitkiä luisuja valorivien keskellä.',
    points: AIRPORT_POINTS,
    airport: true,
    theme: {
      scenery: 'airport',
      view: 2600,
      fog: 0x0a0d14,
      haze: 0.3,
      sky: { zenith: 0x03050b, hills: 0, aurora: 0, city: 0 },
      ambient: { sky: 0x6a7690, ground: 0x2c2f36, intensity: 0.62 },
      moonlight: 0.25,
      lamps: 0xf3f1ea,
      lampPower: 3.4,
      lampStyle: 'flood',
      skidMarks: { color: 0x050506, strength: 0.6 },
      ground: { color: 0x3a3c2a },
      field: FIELD,
      plants: { needles: 1.6, grass: 1.7, hedge: 0x10160d },
    },
    /** Pilvetön kesäpäivä: korkea aurinko ja terävät varjot. */
    day: {
      fog: 0x96c6f0,
      haze: 0.14,
      sky: { zenith: 0x1a62b8, cloud: 0xffffff, shade: 0xc4d0da, cover: -0.4, hills: null },
      sun: { from: [-9, 15, 11], color: 0xfff2dc, light: 6.4, glow: 0.35, softness: 1, clear: true },
      ambient: { sky: 0xb4d0ee, ground: 0x8a8576, intensity: 1.7 },
      skidMarks: { color: 0x141416, strength: 0.5 },
      ground: { color: 0x8a8558 },
      field: FIELD,
      plants: { needles: 2.6, grass: 2.4, hedge: 0x1a2413 },
    },
  },
];
