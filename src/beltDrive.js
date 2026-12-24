/**
 * Moottorikelkan variaattori: hihna muuttaa välitystä portaattomasti, joten kaasulla kierrokset nousevat heti
 * tehoalueelle ja pysyvät siellä vauhdin kasvaessa. Vaikuttaa vain ääneen. Kentät ovat samat kuin tiedostossa drivetrain.js.
 */
const ENGAGE = 0.42; // osuus kierrosalueesta, jossa kytkin alkaa vetää
const LIMITER_TIME = 0.05;

export const createBeltDrive = (spec) => ({ spec, rpm: spec.idle, gear: 0, load: 0, cut: 0, limiting: 0 });

export function updateBeltDrive(engine, ride, { throttle, brake }, dt) {
  const { idle, limit, peak, response } = engine.spec;
  const pace = Math.min(Math.max(ride.speed, 0) / ride.handling.topSpeed, 1);
  // Ilmassa ja sutiessa tela pyörii ilman vastusta, ja kierrokset karkaavat rajoittimelle.
  const free = ride.air > 0 ? 1 : 0.55 * ride.wheelspin;
  const engage = idle + (peak - idle) * ENGAGE;
  const pulling = engage + (peak - engage) * Math.min(throttle * 1.25, 1) * (0.72 + 0.28 * pace);
  const coasting = idle + (engage - idle) * Math.min(pace * 2.2, 1) * (1 - 0.5 * brake);
  const loaded = throttle > 0.05 ? pulling : coasting;
  const target = loaded + (limit * 1.01 - loaded) * free * throttle;
  engine.rpm += (target - engine.rpm) * (1 - Math.exp(-(target > engine.rpm ? response : response * 0.55) * dt));
  engine.limiting = Math.max(engine.limiting - dt, 0);
  if (throttle > 0.2 && engine.rpm > limit * 0.985) engine.limiting = LIMITER_TIME;
  engine.cut = engine.limiting > 0 ? 1 : 0;
  if (engine.cut) engine.rpm -= engine.rpm * 0.7 * dt;
  engine.load += (throttle - engine.load) * (1 - Math.exp(-24 * dt));
}
