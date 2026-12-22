/**
 * Pelin kentät. points on tien keskilinja ylhäältä katsottuna (x, z) suljettuna lenkkinä,
 * ja theme määrää värit, valon ja maiseman.
 */
export const LEVELS = [
  {
    id: 'metsatie',
    name: 'Metsätie',
    description: 'Märkä tie kuusien keskellä. Pitkiä kaarteita ja yksi tiukka mutka.',
    points: [
      [0, 0], [0, -70], [-30, -130], [-100, -150], [-150, -205],
      [-230, -200], [-255, -130], [-205, -80], [-215, -10], [-175, 60],
      [-100, 50], [-60, 95], [-10, 75],
    ],
    theme: {
      scenery: 'forest',
      fog: 0x121a22,
      sky: { zenith: 0x060f1d, hills: 1, aurora: 0, city: 0 },
      ambient: { sky: 0x7f90a8, ground: 0x1c1f18, intensity: 1.15 },
      moonlight: 0.7,
      lamps: 0xdce9ff,
      road: { asphalt: 0x3d3e40, verge: 0x3b382f, wetness: 1, snow: 0 },
      ground: { color: 0x23261a },
    },
  },
  {
    id: 'talvitie',
    name: 'Talvitie',
    description: 'Luminen metsä ja revontulet. Pitkiä, nopeita kaarteita peräkkäin.',
    points: [
      [0, 0], [0, -80], [40, -145], [30, -215], [-40, -245], [-95, -195],
      [-90, -120], [-150, -80], [-220, -110], [-275, -50], [-235, 25],
      [-150, 25], [-105, 80], [-30, 75],
    ],
    theme: {
      scenery: 'winter',
      fog: 0x1a2a3d,
      sky: { zenith: 0x071426, hills: 1, aurora: 1, city: 0 },
      ambient: { sky: 0x86a6d6, ground: 0x50607a, intensity: 1.5 },
      moonlight: 1,
      lamps: 0xffe2b8,
      lampPower: 0.45, // valkoinen lumi heijastaa paljon valoa
      road: { asphalt: 0x42454a, verge: 0x8c9aac, wetness: 0.8, snow: 1 },
      ground: { color: 0x93a2b6 },
    },
  },
  {
    id: 'satama',
    name: 'Satama',
    description: 'Konttien ja nostureiden välissä. Lyhyitä suoria ja tiukkoja mutkia.',
    points: [
      [0, 0], [0, -70], [0, -140], [-40, -182], [-98, -165], [-108, -108],
      [-62, -72], [-75, -20], [-135, -28], [-185, -78], [-235, -45],
      [-222, 28], [-150, 55], [-90, 48], [-32, 68],
    ],
    theme: {
      scenery: 'harbour',
      fog: 0x231d1e,
      sky: { zenith: 0x080b14, hills: 0, aurora: 0, city: 1 },
      ambient: { sky: 0x8a90a8, ground: 0x2c2420, intensity: 1.5 },
      moonlight: 0.6,
      lamps: 0xffb468,
      road: { asphalt: 0x3a3a3b, verge: 0x3f3f3f, wetness: 1, snow: 0 },
      ground: { color: 0x34343a, eastEdge: 36 },
    },
  },
  {
    id: 'kaupunki',
    name: 'Kaupunki',
    description: 'Neonvaloja ja märkiä katuja. Pitkiä suoria, kulmia ja tunneli.',
    points: [
      [0, 0], [0, -70], [0, -135], [-24, -172], [-80, -180], [-124, -160],
      [-136, -112], [-160, -76], [-215, -68], [-250, -38], [-254, 20],
      [-228, 58], [-170, 68], [-100, 68], [-38, 62],
    ],
    theme: {
      scenery: 'city',
      tunnel: [0.7, 0.83], // osuus kierroksesta
      fog: 0x1b1728,
      sky: { zenith: 0x090a18, hills: 0, aurora: 0, city: 1 },
      ambient: { sky: 0x8a86b0, ground: 0x2a2230, intensity: 1.35 },
      moonlight: 0.5,
      lamps: 0xffd9b0,
      lampPower: 0.8,
      road: { asphalt: 0x37373b, verge: 0x4a4a4e, wetness: 1, snow: 0 },
      ground: { color: 0x2c2c32 },
    },
  },
];
