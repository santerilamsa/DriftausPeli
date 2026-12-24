/**
 * 450-kuutioisen motocrosspyörän ajettavuus (rideModel.js, bikeModel.js). base on tallattu savi, soft hiekka ja irtomaa
 * ja slick märkä savi. Kentät on selitetty tiedostossa sled.js; muut:
 *   berm       kuinka paljon vallin kaltevuus lisää pitoa kaarteessa
 *   wheelie    takarenkaalla ajon kulma (rad) ja vauhdit (m/s), joilla se onnistuu
 *   springs    jousitus: taajuus (Hz), vaimennus ja liikevara [ulos, kasaan] metreinä sekä akselien etäisyydet
 */
export const BIKE = {
  lean: 1, // auton kentät, joita yhteinen koodi lukee
  steering: 1.1,
  engine: 12.5, // m/s²
  topSpeed: 30, // m/s
  response: 8,
  brake: 10.5,
  reverse: 2.2,
  lock: 0.55, // etupyörän kääntökulma (rad)
  turn: 2.3, // jyrkin kääntyminen hiljaisessa vauhdissa (rad/s)
  airYaw: 0.45,
  berm: 1.25,
  surfaces: {
    base: { drive: 11, bite: 13, drag: 0.8, speedDrag: 0.05, stop: 1, nimble: 7.5, loose: 1, settle: 1 },
    soft: { drive: 9, bite: 11, drag: 2.6, speedDrag: 0.21, stop: 1.15, nimble: 5.2, loose: 1.12, settle: 0.65 },
    slick: { drive: 7, bite: 9, drag: 0.7, speedDrag: 0.05, stop: 0.6, nimble: 5, loose: 1.25, settle: 0.6 },
  },
  slide: {
    angle: 0.95, // suurin luisukulma (rad)
    power: 0.74, flick: 1, brake: 0.55, coast: 0.1,
    spring: 17, damping: 0.8,
    drag: 0.28,
    pull: 0.3,
  },
  flight: { front: 0.74, rear: 0.74, side: 0.5, airControl: 0.5, airThrottle: 0.55, whip: 0.42, clean: 9.2, level: 0.45, rough: 14, spring: 1.8, damping: 0.45 },
  wheelie: { angle: 0.62, from: 2.5, to: 24 },
  springs: { front: 0.74, rear: 0.74, frequency: 1.75, damping: 0.42, travel: [-0.11, 0.19] },
};
