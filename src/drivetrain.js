import { engineOf } from './engines.js';
import { WHEEL_RADIUS } from './vehicle.js';

/** Moottorin kierrokset ja automaattivaihteisto. Vaikuttaa vain ääneen, ei autoon. */
const DOWNSHIFT = 0.8; // osuus vaihtokierroksista; alemmalle vaihdetaan, kun sen kierrokset jäisivät tämän alle
const SHIFT_TIME = 0.16;
const LIMITER_TIME = 0.055; // näin kauan rajoitin katkoo sytytystä kerrallaan
const LIMITER_DROP = 26; // 1/s, kierrosten lasku katkon aikana suhteessa vetoon
const HELD = 0.7; // s rajoittimella, jonka jälkeen vaihdetaan luisussakin

/** engine.cut on 1, kun rajoitin katkoo sytytystä, ja engine.load on kaasu 0…1 vaihdot mukaan lukien. */
export function createDrivetrain(spec = engineOf()) {
  return { spec, rpm: spec.idle, gear: 0, load: 0, cut: 0, shifting: 0, blip: false, limiting: 0, held: 0 };
}

export function updateDrivetrain(engine, vehicle, { throttle, handbrake }, dt) {
  const { gears, final, idle, limit, upshift, response } = engine.spec;
  const rpmAt = (speed, gear) => (speed / (2 * Math.PI * WHEEL_RADIUS)) * 60 * gears[gear] * final;
  const sliding = vehicle.rearSlide > 0.4;
  // Luisussa takapyörät sutivat, joten kierrokset nousevat auton nopeutta korkeammalle.
  const wheelSpeed = Math.abs(vehicle.speed) * (1 + 0.45 * throttle * vehicle.rearSlide);

  engine.shifting = Math.max(engine.shifting - dt, 0);
  if (engine.shifting === 0) {
    const wantsUp = rpmAt(wheelSpeed, engine.gear) > upshift && (!sliding || engine.held > HELD);
    if (wantsUp && engine.gear < gears.length - 1) {
      engine.gear++;
      engine.shifting = SHIFT_TIME;
      engine.blip = false;
      engine.held = 0;
    } else if (engine.gear > 0 && rpmAt(wheelSpeed, engine.gear - 1) < upshift * DOWNSHIFT) {
      engine.gear--;
      engine.shifting = SHIFT_TIME;
      engine.blip = engine.rpm > idle * 2; // välikaasu
    }
  }

  // Käsijarru avaa kytkimen; liikkeellelähdössä kytkin luistaa.
  const free = idle + throttle * (limit - idle) * (handbrake ? 0.78 : 0.35);
  const driven = handbrake ? 0 : rpmAt(wheelSpeed, engine.gear);
  const target = Math.min(Math.max(free, driven, idle), limit);
  engine.rpm += (target - engine.rpm) * (1 - Math.exp(-response * dt));

  engine.limiting = Math.max(engine.limiting - dt, 0);
  if (throttle > 0.2 && engine.rpm > limit * 0.985) engine.limiting = LIMITER_TIME;
  engine.cut = engine.limiting > 0 ? 1 : 0;
  if (engine.cut) engine.rpm -= engine.rpm * 0.04 * (1 - Math.exp(-LIMITER_DROP * dt));
  engine.held = sliding && engine.rpm > limit * 0.93 ? engine.held + dt : 0;

  let load = throttle;
  if (engine.shifting > 0) load = engine.blip ? Math.max(throttle, 0.4) : 0.1;
  engine.load += (load - engine.load) * (1 - Math.exp(-24 * dt));
}
