/**
 * Moottorikelkan ajettavuus (rideModel.js). base on tampattu lumi, soft irtolumi ja slick jää:
 *   drive    telan pito vetoon (m/s²)     bite    suksien pito kaarteessa (m/s²)
 *   drag, speedDrag  lumen vastus (m/s², 1/s)     stop    jarrun teho
 *   nimble   kuinka nopeasti kaarre alkaa (1/s)   loose, settle  perän luisuherkkyys ja luisun jäykkyys
 */
export const SLED = {
  lean: 1, // auton kentät, joita yhteinen koodi lukee
  steering: 1.15,
  engine: 10.5, // m/s²
  topSpeed: 36, // m/s, vastukset jättävät huipun noin 110 km:iin tunnissa
  response: 6,
  brake: 9,
  reverse: 3,
  lock: 0.5, // suksien kääntökulma (rad)
  turn: 1.75, // jyrkin kääntyminen hiljaisessa vauhdissa (rad/s)
  airYaw: 0.5,
  surfaces: {
    base: { drive: 9, bite: 12.5, drag: 0.9, speedDrag: 0.05, stop: 1, nimble: 6.5, loose: 1, settle: 1 },
    soft: { drive: 7, bite: 9.5, drag: 1.9, speedDrag: 0.18, stop: 1.1, nimble: 4.2, loose: 1.15, settle: 0.6 },
    slick: { drive: 4.2, bite: 7, drag: 0.35, speedDrag: 0.03, stop: 0.45, nimble: 3.4, loose: 1.25, settle: 0.5 },
  },
  slide: {
    angle: 0.92, // suurin luisukulma (rad)
    power: 0.78, flick: 1, brake: 0.6, coast: 0.16, // kaasun, käsijarrun (paino perälle), jarrun ja rullauksen osuus siitä
    spring: 15, damping: 0.78,
    drag: 0.3, // 1/s; luisu syö vauhtia
    pull: 0.28, // luisussa perän potku kiristää kaarretta
  },
  flight: { front: 1.05, rear: 0.75, side: 0.48, airControl: 0.3, whip: 0.24, clean: 7.6, rough: 11.5, spring: 1.9, damping: 0.42 },
};
