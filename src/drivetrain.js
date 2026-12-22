import { WHEEL_RADIUS } from './vehicle.js';

/** Moottorin kierrokset ja automaattivaihteisto. Vaikuttaa toistaiseksi vain ääneen. */
export const IDLE_RPM = 950;
export const MAX_RPM = 7600;

const RATIOS = [14.5, 9.6, 7.1, 5.8, 4.9]; // kokonaisvälitykset vaihteittain
const UPSHIFT_RPM = 7000;
const DOWNSHIFT_RPM = 5600; // alemman vaihteen kierrokset, joilla sille vaihdetaan
const SHIFT_TIME = 0.16;
const RESPONSE = 11; // 1/s

const rpmAt = (speed, gear) => (speed / (2 * Math.PI * WHEEL_RADIUS)) * 60 * RATIOS[gear];

export function createDrivetrain() {
  return { rpm: IDLE_RPM, gear: 0, load: 0, shifting: 0 };
}

export function updateDrivetrain(engine, vehicle, { throttle, handbrake }, dt) {
  const sliding = vehicle.rearSlide > 0.4;
  // Luisussa takapyörät sutivat, joten kierrokset nousevat auton nopeutta korkeammalle.
  const wheelSpeed = Math.abs(vehicle.speed) * (1 + 0.45 * throttle * vehicle.rearSlide);

  engine.shifting = Math.max(engine.shifting - dt, 0);
  if (engine.shifting === 0) {
    if (!sliding && engine.gear < RATIOS.length - 1 && rpmAt(wheelSpeed, engine.gear) > UPSHIFT_RPM) {
      engine.gear++;
      engine.shifting = SHIFT_TIME;
    } else if (engine.gear > 0 && rpmAt(wheelSpeed, engine.gear - 1) < DOWNSHIFT_RPM) {
      engine.gear--;
      engine.shifting = SHIFT_TIME;
    }
  }

  // Käsijarru avaa kytkimen; liikkeellelähdössä kytkin luistaa.
  const free = IDLE_RPM + throttle * (handbrake ? 5200 : 2300);
  const driven = handbrake ? 0 : rpmAt(wheelSpeed, engine.gear);
  const target = Math.min(Math.max(free, driven, IDLE_RPM), MAX_RPM);
  engine.rpm += (target - engine.rpm) * (1 - Math.exp(-RESPONSE * dt));

  const load = engine.shifting > 0 ? 0.15 : throttle;
  engine.load += (load - engine.load) * (1 - Math.exp(-18 * dt));
}
