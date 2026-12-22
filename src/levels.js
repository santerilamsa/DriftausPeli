/**
 * Pelin kentät. points on tien keskilinja ylhäältä katsottuna (x, z) suljettuna lenkkinä,
 * ja theme määrää värit, valon ja maiseman.
 */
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
      sky: { zenith: 0x060f1d, hills: 1, aurora: 0, city: 0 },
      ambient: { sky: 0x8495ab, ground: 0x23261f, intensity: 1.7 },
      moonlight: 0.7,
      lamps: 0xdce9ff,
      road: { asphalt: 0x3d3e40, verge: 0x3b382f, wetness: 1, snow: 0 },
      ground: { color: 0x4a4a35, look: 'litter' },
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
      sky: { zenith: 0x071426, hills: 1, aurora: 1, city: 0 },
      ambient: { sky: 0x86a6d6, ground: 0x50607a, intensity: 1.5 },
      moonlight: 1,
      lamps: 0xffe2b8,
      lampPower: 0.45, // valkoinen lumi heijastaa paljon valoa
      road: { asphalt: 0x42454a, verge: 0x8c9aac, wetness: 0.8, snow: 1 },
      ground: { color: 0x9aa5b4, look: 'snow' },
    },
  },
  {
    id: 'satama',
    name: 'Satama',
    description: 'Pitkä laiturisuora ja sen jälkeen tiukkoja mutkia konttien välissä.',
    points: [
      [0, 0], [0, -70], [0, -140], [0, -205], [-28, -245], [-85, -250],
      [-122, -210], [-100, -155], [-62, -115], [-62, -60], [-88, -24], [-135, -28],
      [-185, -78], [-190, -145], [-210, -205], [-250, -238], [-315, -238], [-358, -208],
      [-355, -150], [-315, -108], [-265, -75], [-245, -20], [-285, 22], [-350, 30],
      [-388, 68], [-388, 130], [-350, 170], [-285, 172], [-235, 145], [-205, 95],
      [-155, 78], [-118, 115], [-90, 165], [-40, 170], [-5, 130], [0, 70],
    ],
    theme: {
      scenery: 'harbour',
      fog: 0x231d1e,
      sky: { zenith: 0x080b14, hills: 0, aurora: 0, city: 1 },
      ambient: { sky: 0x8a90a8, ground: 0x3a2e28, intensity: 2 },
      moonlight: 0.6,
      lamps: 0xffb468,
      road: { asphalt: 0x3a3a3b, verge: 0x3f3f3f, wetness: 1, snow: 0 },
      ground: { color: 0x48474a, look: 'concrete', eastEdge: 36 },
    },
  },
  {
    id: 'kaupunki',
    name: 'Kaupunki',
    description: 'Neonvaloja ja märkiä katuja. Pitkiä suoria, jyrkkiä kulmia ja tunneli.',
    points: [
      [0, 0], [0, -70], [0, -140], [0, -215], [-12, -250], [-46, -262],
      [-130, -262], [-200, -260], [-238, -248], [-250, -215], [-248, -165], [-230, -138],
      [-190, -130], [-128, -126], [-96, -104], [-88, -60], [-98, -22], [-135, -8],
      [-225, -8], [-310, -10], [-344, -24], [-358, -64], [-364, -125], [-382, -178],
      [-430, -198], [-472, -172], [-484, -115], [-484, -20], [-484, 78], [-470, 114],
      [-434, 128], [-350, 128], [-260, 122], [-170, 128], [-90, 130], [-32, 122],
      [-5, 92],
    ],
    theme: {
      scenery: 'city',
      tunnel: [0.8, 0.875], // osuus kierroksesta
      fog: 0x1b1728,
      sky: { zenith: 0x090a18, hills: 0, aurora: 0, city: 1 },
      ambient: { sky: 0x8a86b0, ground: 0x2a2230, intensity: 1.35 },
      moonlight: 0.5,
      lamps: 0xffd9b0,
      lampPower: 0.8,
      road: {
        asphalt: 0x37373b, verge: 0x4a4a4e, wetness: 1, snow: 0, pavement: 0x46464c,
        crossings: [0.028, 0.075, 0.135, 0.19, 0.245, 0.315, 0.365, 0.425, 0.475, 0.53, 0.6, 0.665, 0.715, 0.765, 0.91, 0.965],
      },
      ground: { color: 0x2c2c32 },
    },
  },
];
