const HALF = 8.5; // auratun uran puolikas leveys (m)
const EDGE = HALF + 0.4; // lumivallin juuri keskilinjasta (m)

/**
 * Jääradan ajettava tila: leveä aurattu ura ja sen reunoilla pehmeät lumivallit. bank kertoo vallin mitat:
 * depth on syvyys, johon auto enintään uppoaa (m), push lumen vastus syvyyden metriä kohti (1/s²), drag kyntämisen
 * hidastus (1/s metriä kohti), hard syvyys, jossa osumasta tulee törmäys, ja view, kuinka pitkälle
 * vallin yli kamera saa mennä (m). Muut kentät ovat samat kuin tiedostossa room.js.
 */
export const ICE_ROOM = {
  half: HALF,
  edgeAt: () => EDGE,
  /** Uran reunaan kertynyt irtolumi hidastaa vain vähän. */
  groundAt: (side, i, distance) => ({ drag: 0.8, speedDrag: 0.05, depth: Math.min(Math.max((distance - HALF + 1.2) / 1.6, 0), 1) }),
  roughAt: (side, i, distance) => Math.min(Math.max((distance - HALF + 1.2) / 1.6, 0), 1) * 0.6,
  wallNormal: null,
  bank: { depth: 3.4, push: 13, drag: 4, hard: 0.8, view: 2.4 },
};
