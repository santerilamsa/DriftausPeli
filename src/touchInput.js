import { shapeInput } from './gamepad.js';

const STEER = { dead: 0.06, full: 1, softness: 0.4 };
const REACH = 0.16; // täyden ohjauksen matka osuutena ruudun lyhyemmästä sivusta
const REACH_LIMITS = [48, 90]; // px; peukalon liike on sama myös tabletilla
const SHARED = 1.3; // näin lähellä (painikkeen säteinä) myös viereinen painike on pohjassa
const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: 0, flip: 0 };

/**
 * Painikkeet, joita sormi painaa: lähin aina, joten sormi saa liukua reunan yli, ja toinen sen vieressä. Niin yksi
 * peukalo painaa kahden painikkeen välistä kaasun ja käsijarrun yhtä aikaa.
 */
export function buttonsAt(x, y, buttons) {
  const [first, second] = buttons
    .map(({ input, x: left, y: top, radius }) => ({ input, away: Math.hypot(x - left, y - top) / radius }))
    .sort((a, b) => a.away - b.away);
  if (!first) return [];
  return second?.away < SHARED ? [first.input, second.input] : [first.input];
}

/**
 * Sormet ajosyötteiksi. Ruudun vasen puoli on ohjaus: sormi alkaa keskeltä mistä tahansa ja kääntää sivulle liukumalla.
 * Oikea puoli kuuluu painikkeille. Koordinaatit ovat ruudun kuvapisteitä.
 */
export function createTouchInput() {
  const fingers = new Map(); // sormen tunnus → { center, x, y } ohjauksessa tai { inputs } painikkeilla
  let layout = { width: 0, height: 0, buttons: [] };
  const reach = () => Math.min(Math.max(REACH * Math.min(layout.width, layout.height), REACH_LIMITS[0]), REACH_LIMITS[1]);
  const steering = () => [...fingers.values()].find(({ inputs }) => !inputs);

  function place(finger, x, y) {
    if (finger.inputs) {
      finger.inputs = buttonsAt(x, y, layout.buttons);
      return;
    }
    // Ääriasennon ohi liukuva sormi vetää keskikohdan mukanaan, joten vastaohjaus alkaa heti.
    finger.center = Math.min(Math.max(finger.center, x - reach()), x + reach());
    Object.assign(finger, { x, y });
  }

  return {
    /** buttons: [{ input, x, y, radius }]. Ruudun koko voi muuttua kesken ajon, joten ruudulla olevat sormet jäävät voimaan. */
    setLayout(next) {
      layout = next;
    },
    down(id, x, y) {
      if (x >= layout.width / 2) fingers.set(id, { inputs: [] });
      else if (!steering()) fingers.set(id, { center: x, x, y });
      else return;
      place(fingers.get(id), x, y);
    },
    move(id, x, y) {
      const finger = fingers.get(id);
      if (finger) place(finger, x, y);
    },
    up: (id) => fingers.delete(id),
    clear: () => fingers.clear(),
    /** Ohjaava sormi piirtoa varten: { center, x, y, reach } tai null. */
    thumb() {
      const finger = steering();
      return finger ? { ...finger, reach: reach() } : null;
    },
    /** Ajosyötteet. steer on positiivinen vasemmalle, ja steering kertoo, onko sormi ohjauksessa. */
    read() {
      const input = { ...IDLE, steering: false };
      for (const { inputs, center, x } of fingers.values()) {
        if (inputs) for (const name of inputs) input[name] = 1;
        else Object.assign(input, { steer: shapeInput((center - x) / reach(), STEER), steering: true });
      }
      return input;
    },
  };
}
