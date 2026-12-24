import { wrapAngle } from './carState.js';
import { WHEEL_RADIUS } from './vehicle.js';

const KEPT = 40; // viimeisimmän neljän sekunnin tilat
const INTERVAL = 0.1; // s; tilojen lähetysväli
const SPARE = 0.03; // s
const LONGEST_LAG = 1.2; // s; hitaammalla yhteydellä auto liikkuu nykien
const CATCH_UP = 0.12; // viiveen muutos nopeuttaa tai hidastaa autoa enintään näin paljon
const JUMP = 0.8; // s; tätä isompi ero korjataan kerralla
const COAST = 0.25; // s; näin pitkään auto jatkaa liikettään ilman uutta tilaa
const SILENT = 2.5; // s; liikkuvasta autosta ei ole kuulunut mitään
const TELEPORT = 25; // m; isompi hyppy näytetään heti eikä liu'uteta

const LINEAR = ['steer', 'climb', 'bank', 'pitch', 'roll', 'rearSlide', 'frontSlide', 'rearRoll', 'speed', 'sideSpeed'];

/** Hermiten käyrä arvosta toiseen, kun muutosnopeudet päissä tunnetaan. */
function curve(a, rateA, b, rateB, part, span) {
  const [t2, t3] = [part ** 2, part ** 3];
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + part) * span * rateA + (3 * t2 - 2 * t3) * b + (t3 - t2) * span * rateB;
}

/**
 * Toisen pelaajan auto verkosta tulleista tiloista. Autoa näytetään hieman jäljessä, jotta kaksi tilaa on aina
 * tiedossa ja väli voidaan laskea. Viive mukautuu yhteyteen: se on hitaimman viimeaikaisen viestin mukainen.
 * vehicle kelpaa piirrolle ja savulle ajomallin auton paikalle. Ajat ovat sekunteja lähdöstä.
 */
export function createRemoteCar(place, handling = { lean: 1 }) {
  const vehicle = {
    y: 0, climb: 0, bank: 0, ...place, handling,
    speed: 0, sideSpeed: 0, driftAngle: 0, steer: 0, pitch: 0, roll: 0, rearSlide: 0, frontSlide: 0, rearRoll: 0,
    frontSpin: 0, rearSpin: 0, plough: null, impact: 0,
  };
  let states = []; // aikajärjestyksessä
  let lags = []; // viestien viiveet
  let lag = null;
  let lastArrival = -Infinity;
  let shown = null;

  function between(a, b, time) {
    const span = b.time - a.time;
    const part = (time - a.time) / span;
    if (Math.hypot(b.x - a.x, b.z - a.z) > TELEPORT) return Object.assign(vehicle, pick(part < 1 ? a : b));
    vehicle.x = curve(a.x, a.velocity.x, b.x, b.velocity.x, part, span);
    vehicle.z = curve(a.z, a.velocity.z, b.z, b.velocity.z, part, span);
    vehicle.y = a.y + (b.y - a.y) * part;
    const turn = wrapAngle(b.heading - a.heading);
    vehicle.heading = curve(a.heading, a.yawRate, a.heading + turn, b.yawRate, part, span);
    for (const name of LINEAR) vehicle[name] = a[name] + (b[name] - a[name]) * part;
    return vehicle;
  }
  const pick = ({ x, y, z, heading, ...rest }) => ({ x, y, z, heading, ...Object.fromEntries(LINEAR.map((name) => [name, rest[name]])) });

  function beyond(last, time) {
    const more = Math.min(time - last.time, COAST);
    Object.assign(vehicle, pick(last));
    vehicle.x += last.velocity.x * more;
    vehicle.z += last.velocity.z * more;
    vehicle.y += last.climb * last.speed * more;
    vehicle.heading += last.yawRate * more;
    if (time - last.time > COAST) vehicle.rearSlide = vehicle.frontSlide = vehicle.speed = vehicle.sideSpeed = vehicle.rearRoll = 0;
  }

  return {
    vehicle,
    braking: false,
    /** Uusi tila (unpackCar), joka saapui hetkellä now. Vanhentunut tai toistuva jää pois. */
    push(state, now) {
      if (!state || state.time <= (states.at(-1)?.time ?? -1) || state.time > now + 5) return;
      states.push(state);
      lags.push(now - state.time);
      states = states.slice(-KEPT);
      lags = lags.slice(-KEPT);
      lastArrival = now;
    },
    /** Siirtää auton hetkeen now ja kertoo, onko autosta tuoretta tietoa. */
    update(now, dt) {
      if (!states.length) return true; // vielä lähtöpaikallaan
      const wanted = Math.min(Math.max(...lags) + INTERVAL + SPARE, LONGEST_LAG);
      if (lag === null || Math.abs(wanted - lag) > JUMP) lag = wanted;
      lag += Math.min(Math.max(wanted - lag, -CATCH_UP * dt), CATCH_UP * dt);
      const time = Math.max(now - lag, shown ?? -Infinity); // auto ei koskaan peruuta ajassa
      shown = time;

      const next = states.findIndex((state) => state.time > time);
      const before = next < 0 ? states.at(-1) : states[next - 1];
      this.braking = (before ?? states[0]).braking;
      if (next < 0) beyond(before, time);
      else if (before) between(before, states[next], time);
      const { speed, sideSpeed, rearRoll } = vehicle;
      vehicle.driftAngle = speed > 0 && Math.hypot(speed, sideSpeed) > 3 ? Math.atan2(sideSpeed, speed) : 0;
      vehicle.frontSpin = (vehicle.frontSpin - (speed / WHEEL_RADIUS) * dt) % (Math.PI * 2);
      vehicle.rearSpin = (vehicle.rearSpin - rearRoll * dt) % (Math.PI * 2);
      const last = states.at(-1);
      return now - lastArrival < SILENT || Math.hypot(last.speed, last.sideSpeed) < 1;
    },
  };
}
