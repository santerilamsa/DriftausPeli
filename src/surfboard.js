/**
 * Shortboardin ajettavuus (rideModel.js, surfModel.js). base on puhdas vesi, soft kuohu; slick ei esiinny. Kentät on
 * selitetty tiedostossa sled.js. Moottoria ei ole: engine on aallon työntö (m/s²), ja ajomalli laskee sen
 * aallosta joka hetki. Muut:
 *   wave    push on työntö jyrkällä seinämällä ja glide tasaisella vedellä ja carve työstetyn käännöksen lisä (m/s²), trim ilman kaasutta saatava osuus työnnöstä, far matka murtumiskohdasta
 *           [alku, loppu] (m), jolla työntö heikkenee seinämän loivetessa
 *   lead    kuinka kauas murtumiskohdan edelle lauta asettuu seinämällä ja putkiosuudella (m)
 */
export const SURFBOARD = {
  lean: 1, // auton kentät, joita yhteinen koodi lukee
  steering: 1.6, // näppäinohjaus kääntyy viiveettä
  engine: 7.6,
  topSpeed: 21,
  response: 5,
  brake: 6.5,
  reverse: 0,
  lock: 0.5,
  turn: 3.1,
  airYaw: 1.1,
  surfaces: {
    base: { drive: 14, bite: 18, drag: 0.8, speedDrag: 0.27, stop: 1, nimble: 13, loose: 1, settle: 1 },
    soft: { drive: 9, bite: 9, drag: 1.6, speedDrag: 0.42, stop: 0.9, nimble: 5, loose: 0.8, settle: 0.7 },
    slick: { drive: 14, bite: 18, drag: 0.8, speedDrag: 0.27, stop: 1, nimble: 13, loose: 1, settle: 1 },
  },
  slide: {
    angle: 1.0, // suurin luisukulma (rad)
    power: 0.36, flick: 1, brake: 0.2, coast: 0.14,
    spring: 20, damping: 0.8,
    drag: 0.2,
    pull: 0.25,
    from: [3.5, 8], // m/s
  },
  flight: { front: 0.7, rear: 0.7, side: 0.26, follow: 1.1, airControl: 0.35, airThrottle: 0.3, whip: 0.35, clean: 15.5, level: 0.95, rough: 20, spring: 2.2, damping: 0.5 },
  wave: { push: 7.6, glide: 2.1, trim: 0.72, carve: 5, far: [9, 24] },
  lead: { wall: 8, tube: -5.5 },
};
