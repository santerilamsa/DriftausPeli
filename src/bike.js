/**
 * 450-kuutioisen motocrosspyörän ajettavuus (rideModel.js, bikeModel.js). base on tallattu savi, soft hiekka ja irtomaa
 * ja slick märkä savi. Kentät on selitetty tiedostossa sled.js; muut:
 *   berm       kuinka paljon vallin kaltevuus lisää pitoa kaarteessa
 *   wheelie    takarenkaalla ajon kulma (rad) ja vauhdit (m/s), joilla se onnistuu; wait on aika (s), jonka käsijarrua pidetään suoralla
 *   springs    jousitus: taajuus (Hz), vaimennus ja liikevara [ulos, kasaan] metreinä sekä akselien etäisyydet
 */
export const BIKE = {
  lean: 1, // auton kentät, joita yhteinen koodi lukee
  steering: 1.3,
  tip: 9, // 1/s; kuinka nopeasti pyörä kallistuu mutkaan
  engine: 13.5, // m/s²
  topSpeed: 33.5, // m/s
  response: 8,
  brake: 10.5,
  reverse: 2.2,
  lock: 0.55, // etupyörän kääntökulma (rad)
  turn: 2.45, // jyrkin kääntyminen hiljaisessa vauhdissa (rad/s)
  airYaw: 0.8,
  airTurn: 3.2, // m/s²; painolla voi hieman korjata lentorataa
  share: 0.6, // kaarteessa näin suuri osa vedosta menee kääntymiseen
  berm: 1.9,
  surfaces: {
    base: { drive: 13.5, bite: 14.3, drag: 0.8, speedDrag: 0.045, stop: 1, nimble: 13, loose: 1, settle: 1 },
    soft: { drive: 10.5, bite: 11.5, drag: 2.4, speedDrag: 0.17, stop: 1.15, nimble: 9, loose: 1.1, settle: 0.65 },
    slick: { drive: 9.5, bite: 11, drag: 0.7, speedDrag: 0.05, stop: 0.75, nimble: 9, loose: 1.15, settle: 0.6 },
  },
  slide: {
    angle: 0.95, // suurin luisukulma (rad)
    power: 0.36, flick: 1, brake: 0.3, coast: 0.06,
    hold: 0.8, keep: 0.2, // käsijarrulla aloitettu luisu jatkuu kaasulla ja loppuu, kun ohjaus suoristuu
    spring: 17, damping: 0.8,
    drag: 0.28,
    pull: 0.3,
  },
  flight: { front: 0.74, rear: 0.74, side: 0.5, airControl: 0.5, airThrottle: 0.55, whip: 0.42, clean: 9.2, level: 0.45, rough: 14, spring: 1.8, damping: 0.45 },
  wheelie: { angle: 0.62, from: 2.5, to: 30, wait: 0.3 },
  springs: { front: 0.74, rear: 0.74, frequency: 1.75, damping: 0.42, travel: [-0.11, 0.19] },
};
