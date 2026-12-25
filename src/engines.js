/**
 * Autojen moottorit auton id:n mukaan. Tiedot vaikuttavat vain ääneen: ajettavuus on tiedostossa cars.js.
 *
 * Välitykset, perävälitykset ja sytytysjärjestykset ovat oikeiden autojen. idle, limit ja upshift ovat kierroksia
 * minuutissa, response kertoo, kuinka nopeasti kierrokset muuttuvat (1/s).
 * voice on äänen luonne; sen arvot selitetään tiedostossa engineVoice.js.
 */
const ENGINES = {
  // Nissan RB26DETT: rivikuutonen ja kaksi pientä turboa. Kireä, puhdas ja metallinen ulvonta.
  viima: {
    idle: 950, limit: 8000, upshift: 7750, response: 12,
    gears: [3.827, 2.36, 1.685, 1.312, 1, 0.793], final: 3.545,
    voice: {
      level: 1.2,
      order: [1, 5, 3, 6, 2, 4], revs: 2, banks: [0, 0, 0, 1, 1, 1], bankDelay: 0.0005, uneven: 0.07, jitter: 0.05, lump: 0.1,
      attack: 0.00016, decay: 0.0016, grit: 0.22,
      pipe: { delay: 0.0074, feedback: 0.5, damping: 2600 }, header: { delay: 0.0021, feedback: 0.42 },
      tone: { closed: 1500, open: 7200, bass: 330, drive: 1.3 },
      formants: [[430, 1.1, 3], [1180, 3, 8], [2350, 4, 9], [3500, 4, 6]],
      intake: { frequency: 620, q: 1.6, level: 0.42 },
      clatter: { frequency: 4200, level: 0.05 },
      turbo: { from: 2600, full: 4400, up: 0.32, whistle: [3000, 7200], level: 0.035, hiss: 0.09 },
      release: { level: 0.75, decay: 0.2, from: 5200, to: 2300, flutter: 27, depth: 0.75 },
      pops: { from: 4200, rate: 5, level: 0.8 },
    },
  },
  // Mazda 13B-REW: kaksi roottoria, kumpikin työtahti joka kierroksella. Pakoaukko aukeaa jyrkästi, siksi käheä pörinä.
  varjo: {
    idle: 850, limit: 8200, upshift: 7900, response: 14,
    gears: [3.483, 2.015, 1.391, 1, 0.719], final: 4.1,
    voice: {
      level: 0.91,
      // Roottorilla on kolme työkammiota, joten sama kammio palaa vasta kolmen kierroksen päästä.
      order: [1, 2, 1, 2, 1, 2], revs: 3, banks: [0, 1, 0, 1, 0, 1], bankDelay: 0.0002, uneven: 0.04, jitter: 0.07, lump: 0.75,
      attack: 0.00011, decay: 0.0034, grit: 0.55,
      pipe: { delay: 0.0098, feedback: 0.46, damping: 3800 }, header: { delay: 0.0013, feedback: 0.5 },
      tone: { closed: 2600, open: 9000, bass: 190, drive: 2.2 },
      formants: [[270, 1.4, 5], [760, 1.6, 7], [1650, 1.6, 8]],
      intake: { frequency: 480, q: 1.2, level: 0.3 },
      clatter: { frequency: 5200, level: 0.012 },
      turbo: { from: 1900, full: 3600, up: 0.38, whistle: [3000, 7200], level: 0.035, hiss: 0.1 },
      release: { level: 0.7, decay: 0.27, from: 3900, to: 1500, flutter: 0, depth: 0 },
      pops: { from: 4200, rate: 15, level: 1.25 },
    },
  },
  // Toyota 2JZ-GTE yhdellä isolla turbolla: matala ja täyteläinen, ja vihellys kasvaa pitkään.
  supra: {
    idle: 800, limit: 7300, upshift: 7000, response: 10,
    gears: [3.827, 2.36, 1.685, 1.312, 1, 0.793], final: 3.266,
    voice: {
      level: 1.24,
      order: [1, 5, 3, 6, 2, 4], revs: 2, banks: [0, 0, 0, 1, 1, 1], bankDelay: 0.0016, uneven: 0.13, jitter: 0.06, lump: 0.22,
      attack: 0.0004, decay: 0.0036, grit: 0.2,
      pipe: { delay: 0.0125, feedback: 0.55, damping: 1500 }, header: { delay: 0.0034, feedback: 0.4 },
      tone: { closed: 750, open: 3000, bass: 70, drive: 1.7 },
      formants: [[95, 0.9, 3], [290, 1.3, 6], [820, 2, 3]],
      intake: { frequency: 310, q: 1.3, level: 0.45 },
      clatter: { frequency: 3400, level: 0.02 },
      turbo: { from: 3000, full: 5600, up: 1, whistle: [1700, 5800], level: 0.09, hiss: 0.16 },
      release: { level: 1.15, decay: 0.42, from: 3400, to: 900, flutter: 0, depth: 0 },
      pops: { from: 4200, rate: 6, level: 1 },
    },
  },
  // BMW M10: nelisylinterinen, karhea ja kolahteleva. Turbo herää vasta 4000 kierroksen tuntumassa.
  bmw: {
    idle: 900, limit: 6600, upshift: 6300, response: 9,
    gears: [3.764, 2.043, 1.32, 1], final: 3.36,
    voice: {
      level: 1.13,
      order: [1, 3, 4, 2], revs: 2, banks: [0, 1, 1, 0], bankDelay: 0.0021, uneven: 0.24, jitter: 0.13, lump: 0.3,
      attack: 0.00028, decay: 0.0022, grit: 0.38,
      pipe: { delay: 0.0088, feedback: 0.36, damping: 1900 }, header: { delay: 0.0028, feedback: 0.45 },
      tone: { closed: 1500, open: 3800, bass: 170, drive: 2 },
      formants: [[185, 1.5, 2], [520, 2.2, 8], [1050, 3, 5]],
      intake: { frequency: 400, q: 2, level: 0.55 },
      clatter: { frequency: 2700, level: 0.16 },
      turbo: { from: 3500, full: 4500, up: 0.28, whistle: [2200, 5200], level: 0.06, hiss: 0.13 },
      release: { level: 0.55, decay: 0.24, from: 2400, to: 1200, flutter: 15, depth: 0.9 },
      pops: { from: 3300, rate: 7, level: 0.9 },
    },
  },
  // Moottorikelkan 850-kuutioinen kaksitahtinen kaksonen: sytytys joka kierroksella kummassakin sylinterissä ja
  // paisuntakammio, joka laulaa. Tyhjäkäynti pätkii. Ahdinta ei ole; variaattori pitää kierrokset lähellä arvoa peak.
  kelkka: {
    idle: 1500, limit: 8300, peak: 7750, response: 9,
    voice: {
      level: 1.05,
      order: [1, 2], revs: 1, banks: [0, 1], bankDelay: 0.0009, uneven: 0.16, jitter: 0.12, lump: 0.85,
      attack: 0.00009, decay: 0.0016, grit: 0.5,
      pipe: { delay: 0.0043, feedback: 0.62, damping: 3400 }, header: { delay: 0.0011, feedback: 0.38 },
      tone: { closed: 1900, open: 6800, bass: 150, drive: 2.1 },
      formants: [[255, 2.2, 6], [690, 2.6, 7], [1500, 2.4, 6], [3100, 3, 4]],
      intake: { frequency: 540, q: 1.1, level: 0.6 },
      clatter: { frequency: 3600, level: 0.07 },
      turbo: { from: 9000, full: 9500, up: 1, whistle: [3000, 6000], level: 0, hiss: 0 },
      release: { level: 0, decay: 0.1, from: 2000, to: 1500, flutter: 0, depth: 0 },
      pops: { from: 5200, rate: 6, level: 0.5 },
    },
  },
  // Motocrosspyörän 450-kuutioinen nelitahtinen yksisylinterinen: yksi raskas sytytys joka toisella kierroksella,
  // lyhyt avoin pakoputki ja paljon imuääntä. Matalilla kierroksilla iskut erottuvat, ylhäällä se huutaa.
  motocross: {
    gears: [2.6, 1.95, 1.55, 1.26, 1.05], final: 6.4, idle: 1750, limit: 11200, upshift: 9900, response: 13,
    voice: {
      level: 1.1,
      order: [1], revs: 2, banks: [0], bankDelay: 0, uneven: 0, jitter: 0.07, lump: 0.35,
      attack: 0.00012, decay: 0.0031, grit: 0.42,
      pipe: { delay: 0.0052, feedback: 0.5, damping: 2600 }, header: { delay: 0.0019, feedback: 0.42 },
      tone: { closed: 1500, open: 6200, bass: 95, drive: 2.4 },
      formants: [[165, 2, 7], [420, 2.4, 7], [980, 2.4, 6], [2300, 2.8, 4]],
      intake: { frequency: 360, q: 1, level: 0.7 },
      clatter: { frequency: 4200, level: 0.09 },
      turbo: { from: 12000, full: 12500, up: 1, whistle: [3000, 6000], level: 0, hiss: 0 },
      release: { level: 0, decay: 0.1, from: 2000, to: 1500, flutter: 0, depth: 0 },
      pops: { from: 5600, rate: 9, level: 0.85 },
    },
  },
};

/** Auton moottori id:n mukaan. Tuntematon auto saa oletusmoottorin. */
export const engineOf = (id) => (Object.hasOwn(ENGINES, id) ? ENGINES[id] : ENGINES.viima);
export const ENGINE_IDS = Object.keys(ENGINES);
