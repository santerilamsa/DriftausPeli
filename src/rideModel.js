import { GRAVITY, createFlight, stepFlight } from './flight.js';

/**
 * Ajomalli kelkalle ja muille ajoneuvoille, jotka luisuvat ja hyppäävät. Ajoneuvolaji antaa luvut (spec, esim.
 * sled.js), ja maa kertoo korkeuden ja pinnan (rideGround.js). Tilassa on samat kentät kuin autolla (vehicle.js), joten
 * pisteet, tallenne, kamera ja äänet käyttävät sitä sellaisenaan, ja lisäksi ilmalennon kentät (flight.js).
 *
 * Kulkusuunta kääntyy sen mukaan, paljonko keula saa pidosta kiinni, ja perä heilahtaa sen ulkopuolelle: luisukulma
 * hakeutuu ohjauksen ja kaasun määräämään arvoon, joten ajoneuvo ei pyörähdä eikä kaadu.
 */
const MAX_STEP = 1 / 120;
const IMPACT_FADE = 7; // 1/s
const SLIDING = [5, 11]; // m/s; tällä välillä luisu herää, ellei laji anna omaansa (slide.from)
const CRAWL = 3.5; // m/s; hitaammin ajettaessa perä ei luista
const STUMBLE = 0.7; // s; huonon alastulon jälkeen pito palaa vähitellen

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const smooth = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const approach = (value, target, amount) => (value < target ? Math.min(value + amount, target) : Math.max(value - amount, target));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const mix = (a, b, part) => a + (b - a) * part;

export function createRide({ x = 0, y = 0, z = 0, heading = 0 } = {}, spec) {
  return {
    handling: spec, x, y, z, heading,
    climb: 0, bank: 0, speed: 0, sideSpeed: 0, yawRate: 0,
    steer: 0, // suksien kulma
    throttle: 0,
    driftAngle: 0, slipRate: 0,
    wheelspin: 0, // telan sutiminen 0…1
    rearRoll: 0, // telan nopeus (rad/s) samalla säteellä kuin auton pyörä
    frontSlide: 0, rearSlide: 0,
    frontSpin: 0, rearSpin: 0,
    rollRate: 0, // kallistumisen nopeus, kun lajilla on tip
    pitch: 0, roll: 0, // kiihtyvyys, jota kuljettajan ja rungon asento seuraa (m/s²)
    powder: 0, ice: 0, // pinta ajoneuvon alla
    stumble: 0,
    plough: null, impact: 0,
    ...createFlight(),
  };
}

/** Pinnan ominaisuudet: lajin luvut tampatulle, irtolumelle ja jäälle sekoitettuna. */
function surfaceOf({ surfaces: { base, soft, slick } }, { powder, ice }) {
  const values = {};
  for (const key in base) values[key] = mix(mix(base[key], soft[key], powder), slick[key], ice);
  return values;
}

/** Luisukulma, johon perä pyrkii. Miinus on perä ulkona vasemmalle käännyttäessä. */
function wantedSlip(ride, { steer, handbrake, brake }, surface, speed) {
  const { slide } = ride.handling;
  const loose = smooth(speed, ...(slide.from ?? SLIDING)) * surface.loose;
  const held = slide.hold && ride.throttle > 0.5 && -steer * ride.driftAngle > 0.45 ? slide.hold : 0; // sama suunta, luisu jo päällä
  const power = Math.max(ride.throttle * slide.power, held, handbrake * slide.flick, brake * slide.brake, slide.coast);
  const angle = -steer * slide.angle * power * loose;
  // Kaasu ilman ohjausta pitää alkaneen luisun hetken yllä, joten seuraavaan mutkaan voi heilauttaa.
  const hold = Math.abs(steer) < 0.15 ? ride.driftAngle * (slide.keep ?? 0.55) * ride.throttle * loose : 0;
  return angle + hold;
}

function step(ride, controls, ground, dt) {
  const { handling: spec } = ride;
  const { throttle, brake, steer } = controls;
  const surface = surfaceOf(spec, ride);
  const flying = ride.air > 0;
  ride.throttle = approach(ride.throttle, throttle, (throttle > ride.throttle ? spec.response : 9) * dt);
  ride.steer += (steer * mix(spec.lock, spec.lock * 0.45, smooth(ride.speed, 8, 28)) - ride.steer) * ease(16, dt);
  ride.stumble = Math.max(ride.stumble - dt, 0);

  const speed = Math.hypot(ride.speed, ride.sideSpeed);
  const moving = ride.speed > CRAWL;
  let along = 0; // kiihtyvyys kulkusuuntaan
  let across = 0; // ja siitä vasemmalle

  if (flying) {
    // Ilmassa suunta ei muutu: vain runkoa voi kääntää hieman painolla.
    ride.yawRate += (steer * spec.airYaw - ride.yawRate) * ease(3, dt);
    ride.rollRate = 0;
    along = -0.004 * speed * speed;
    if (spec.airTurn && ride.speed > CRAWL) across = steer * spec.airTurn;
    ride.wheelspin += (throttle * 0.6 - ride.wheelspin) * ease(6, dt);
  } else {
    const grip = 1 - 0.45 * smooth(ride.stumble, 0, STUMBLE);
    const push = spec.engine * ride.throttle * Math.max(1 - (Math.max(ride.speed, 0) / spec.topSpeed) ** 2, 0);
    const traction = surface.drive * grip;
    const turning = spec.share ? 1 - spec.share * Math.min(Math.abs(ride.roll) / surface.bite, 1) ** 2 : 1;
    const drive = Math.min(push, traction) * turning;
    const spinning = clamp((push - drive) / 4 + ride.throttle * smooth(12 - speed, 0, 12) * 0.5 + ride.throttle * Math.abs(ride.driftAngle) * 0.8, 0, 1);
    ride.wheelspin += (spinning - ride.wheelspin) * ease(8, dt);
    const resist = surface.drag + surface.speedDrag * speed + 0.0022 * speed * speed;
    const slope = -GRAVITY * Math.sin(ride.tilt) * Math.sign(ride.speed || 1) * 0.75;

    if (moving) {
      const slide = Math.abs(Math.sin(ride.driftAngle));
      along = drive * Math.cos(ride.driftAngle) - resist * (1 - 0.6 * ride.throttle) - spec.brake * surface.stop * brake - spec.slide.drag * slide * speed + slope;
      // Sukset purevat: kaarre kiristyy ohjauksella, ja luisussa perän potku auttaa mutkan sisään.
      // Vallin kaltevuus kantaa ajoneuvoa mutkan sisään (spec.berm).
      const banked = 1 + (spec.berm ?? 0) * clamp(-Math.sign(steer) * ride.lean, -0.25, 0.7);
      const carve = surface.bite * grip * banked * (1 + spec.slide.pull * Math.min(slide * 2, 1) * ride.throttle);
      const limit = Math.min(carve, speed * spec.turn);
      if (spec.tip) {
        // Raskas pyörä kaatuu ensin mutkaan ja kääntyy vasta sitten: kallistuminen lähtee hitaasti ja kiihtyy.
        ride.rollRate += (spec.tip ** 2 * (steer * limit - ride.roll) - 1.8 * spec.tip * ride.rollRate) * dt;
        ride.roll += ride.rollRate * dt;
      } else ride.roll += (steer * limit - ride.roll) * ease(surface.nimble, dt);
      across = ride.roll;
      const wanted = wantedSlip(ride, controls, surface, speed);
      const stiff = spec.slide.spring * surface.settle;
      ride.slipRate += (stiff * (wanted - ride.driftAngle) - 2 * spec.slide.damping * Math.sqrt(stiff) * ride.slipRate) * dt;
      ride.yawRate = across / speed - ride.slipRate;
    } else {
      // Hiljaa ja peruuttaessa ajoneuvo seuraa suksiaan.
      const backing = brake > 0 && throttle === 0 && ride.speed < 0.6;
      if (backing) along = ride.speed > -spec.reverse ? 3 * brake : 0;
      else if (brake > 0 && ride.speed > 0) along = -spec.brake * brake;
      else along = drive * (ride.speed < 0 ? -1 : 1) - Math.min(resist, speed / dt) * (throttle > 0 ? 0.4 : 1) + (speed > 0.4 || throttle > 0 ? slope : 0);
      ride.slipRate *= Math.exp(-10 * dt);
      ride.roll += (0 - ride.roll) * ease(6, dt);
      ride.yawRate += (ride.speed * steer * 0.32 - ride.yawRate) * ease(12, dt);
    }
    ride.pitch += (along - ride.pitch) * ease(9, dt);
  }

  // Nopeus maailman akseleilla: kulkusuunta kääntyy kiihtyvyyden mukaan, ja keula kääntyy omalla nopeudellaan.
  if (moving || flying) {
    const next = Math.max(speed + along * dt, 0);
    const turn = speed > 1 ? (across / speed) * dt : 0;
    const angle = ride.driftAngle + turn - ride.yawRate * dt;
    ride.speed = next * Math.cos(angle);
    ride.sideSpeed = next * Math.sin(angle);
  } else {
    // along on tässä kulkusuuntaan, joka peruuttaessa on taaksepäin.
    const backing = brake > 0 && throttle === 0 && ride.speed < 0.6;
    const way = backing ? -1 : ride.speed < 0 ? -1 : 1;
    const next = ride.speed + way * along * dt;
    ride.speed = throttle === 0 && !backing && Math.sign(next) !== Math.sign(ride.speed) ? 0 : next;
    ride.sideSpeed *= Math.exp(-8 * dt);
  }
  ride.heading += ride.yawRate * dt;
  const [sin, cos] = [Math.sin(ride.heading), Math.cos(ride.heading)];
  ride.x += (-sin * ride.speed - cos * ride.sideSpeed) * dt;
  ride.z += (-cos * ride.speed + sin * ride.sideSpeed) * dt;

  const flights = ride.flights;
  stepFlight(ride, controls, ride.speed, spec.flight, ground.heightAt, dt);
  if (ride.flights > flights && ride.flight.rough) {
    ride.stumble = STUMBLE;
    ride.impact = Math.max(ride.impact, spec.flight.rough * 0.6);
  }
  settle(ride, surface, controls, dt);
}

/** Kentät, joista pisteet, äänet, jäljet ja hiukkaset lukevat, mitä ajoneuvo tekee. */
function settle(ride, surface, { brake, handbrake }, dt) {
  const speed = Math.hypot(ride.speed, ride.sideSpeed);
  ride.driftAngle = speed > 3 && ride.speed > 0 ? Math.atan2(ride.sideSpeed, ride.speed) : 0;
  const contact = ride.air > 0 ? 0 : 1;
  const going = smooth(speed, 2, 8) * contact;
  const sliding = smooth(Math.abs(ride.driftAngle), 0.1, 0.5);
  ride.rearSlide = going * Math.max(sliding, 0.55 * brake, 0.5 * handbrake, 0.45 * ride.wheelspin);
  ride.frontSlide = going * smooth(Math.abs(ride.roll), 3, surface.bite) * 0.6;
  ride.rearRoll = (Math.max(ride.speed, 0) + ride.wheelspin * 9) / 0.33 * (1 - 0.8 * brake);
  ride.rearSpin = (ride.rearSpin - ride.rearRoll * dt) % (Math.PI * 2 * 8);
}

/** Edistää ajomallia lyhyin askelin. ground on rideGround.js:n maa, jonka barriers-kentät ovat samat kuin autoilla. */
export function updateRide(ride, controls, dt, ground) {
  const steps = Math.ceil(dt / MAX_STEP);
  for (let i = 0; i < steps; i++) {
    step(ride, controls, ground, dt / steps);
    ride.impact *= Math.exp((-IMPACT_FADE * dt) / steps);
    ground.collide(ride, dt / steps);
  }
}
