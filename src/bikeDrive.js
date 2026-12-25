import { updateDrivetrain } from './drivetrain.js';

const FREE = 9; // m/s; näin paljon takarengas pyörii vauhtia nopeammin täydellä kaasulla ilman kuormaa
const seen = { speed: 0, rearSlide: 0 };
const input = { throttle: 0, handbrake: 0 };

/** Motocrosspyörän kierrokset: tavallinen vaihteisto, mutta ilmassa ja sutiessa rengas pyörii kaasun mukaan tyhjää. */
export function updateBikeDrive(engine, bike, { throttle, handbrake }, dt) {
  const flying = bike.air > 0.05;
  seen.speed = Math.max(bike.speed, 0) + FREE * throttle * (flying ? 1 : 0.5 * bike.wheelspin);
  seen.rearSlide = flying ? 1 : bike.rearSlide; // vaihde ei vaihdu kesken hypyn
  input.throttle = throttle;
  input.handbrake = bike.wheelie > 0.15 ? 0 : handbrake; // takarenkaalla ajettaessa kytkin on kiinni
  updateDrivetrain(engine, seen, input, dt);
}
