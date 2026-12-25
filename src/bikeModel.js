import { createRide, updateRide } from './rideModel.js';

const WHEEL = 0.345; // etupyörän säde (m)

/**
 * Motocrosspyörä yhteisen ajomallin (rideModel.js) päällä: ajo takarenkaalla ja kummankin pyörän oma jousitus. Pyörä ei
 * kaadu: huonosta alastulosta seuraa vain vauhdin ja pidon menetys, kuten muillakin hyppäävillä ajoneuvoilla.
 */
const MAX_STEP = 1 / 120;
const FALL = 24; // 1/s²; kuinka nopeasti keula putoaa
const RISE = 13;
const EDGE = { from: 5, rise: 4 }; // m keskilinjasta ja m/s: reunan valli ei ole hyppyri, joten sen yli ajava pyörä ei lennä korkealle
const POWER_LIFT = 0.11; // rad; kaasu keventää keulaa hiljaisessa vauhdissa

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const smooth = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Pyörän lisäkentät, jotka myös tallennetaan uusintaan (recording.js). */
export const createBike = (place, spec) => Object.assign(createRide(place, spec), {
  wheelie: 0, // keulan nousu takapyörän varassa (rad)
  wheelieRate: 0,
  wheelieWait: 0, // kuinka kauan nostoa on pyydetty (s)
  fork: 0, // etu- ja takajousituksen painuma (m), plus on kasassa
  forkRate: 0,
  shock: 0,
  shockRate: 0,
  dip: 0, // kuinka syvällä urassa pyörät ovat (m)
  frontPace: 0, // maan pystynopeus kummankin pyörän alla (m/s)
  rearPace: 0,
});

/** Kaasu ja käsijarru yhdessä suoralla nostavat keulan. Ohjaus, jarru tai kaasun irrotus laskee sen. */
const isLifting = ({ speed, air, driftAngle, handling: { wheelie } }, { throttle, brake, steer, handbrake }) => (
  air === 0 && throttle > 0.4 && handbrake > 0 && brake === 0 && Math.abs(steer) < 0.12 && Math.abs(driftAngle) < 0.15 && speed > wheelie.from && speed < wheelie.to
);

function stepWheelie(bike, controls, lifting, dt) {
  if (bike.air > 0) return;
  const { wheelie, topSpeed } = bike.handling;
  const punch = POWER_LIFT * bike.throttle * smooth(bike.pitch, 3, 9) * (1 - smooth(bike.speed, 6, topSpeed * 0.7)) * (1 - 0.8 * Math.abs(controls.steer));
  const wanted = lifting ? wheelie.angle : punch;
  const pull = wanted > bike.wheelie ? RISE : FALL;
  bike.wheelieRate += (pull * (wanted - bike.wheelie) - 1.7 * Math.sqrt(pull) * bike.wheelieRate) * dt;
  bike.wheelie += bike.wheelieRate * dt;
  if (bike.wheelie > 0) return;
  bike.forkRate += clamp(-bike.wheelieRate * 0.8, 0, 1.6); // keula tömähtää maahan
  bike.wheelie = bike.wheelieRate = 0;
}

function stepSprings(bike, ground, hit, dt) {
  const { front, rear, frequency, damping, travel } = bike.handling.springs;
  const [sin, cos] = [Math.sin(bike.heading), Math.cos(bike.heading)];
  const flying = bike.air > 0;
  const pull = (2 * Math.PI * frequency) ** 2;
  const loads = { fork: clamp(-bike.pitch * 0.006, -0.05, 0.07), shock: clamp(bike.pitch * 0.005, -0.04, 0.06) };
  const press = 0.0035 * Math.min(Math.abs(bike.roll), 20); // kaarrevoima painaa kumpaakin
  for (const [name, rate, pace, reach] of [['fork', 'forkRate', 'frontPace', front], ['shock', 'shockRate', 'rearPace', -rear]]) {
    const lifted = name === 'fork' && bike.wheelie > 0.12;
    const load = flying || lifted ? travel[0] : loads[name] + press;
    if (!flying) {
      // Maan pystynopeuden muutos puristaa jousta: kumpare, kuoppa tai alastulo.
      const [x, z] = [bike.x - sin * reach, bike.z - cos * reach];
      const [ax, az] = [x - sin * 0.25, z - cos * 0.25];
      const next = ((ground.heightAt(ax, az) - ground.heightAt(x, z)) / 0.25) * bike.speed;
      bike[rate] += hit > 0 ? hit * 0.55 : clamp(next - bike[pace], -1.2, 1.2) * (lifted ? 0 : 0.5);
      bike[pace] = next;
    }
    bike[rate] += (-pull * (bike[name] - load) - 4 * Math.PI * frequency * damping * bike[rate]) * dt;
    bike[name] += bike[rate] * dt;
    if (bike[name] < travel[0] || bike[name] > travel[1]) {
      bike[name] = clamp(bike[name], ...travel);
      bike[rate] *= -0.15;
    }
  }
}

/** Edistää ajomallia. ground on rideGround.js:n maa. */
export function updateBike(bike, controls, dt, ground) {
  // Lyhyt käsijarrun painallus on luisun alku: keula nousee vasta, kun jarrua pidetään suoralla.
  bike.wheelieWait = isLifting(bike, controls) ? bike.wheelieWait + dt : 0;
  const lifting = bike.wheelieWait > bike.handling.wheelie.wait;
  const { air, tilt, flights } = bike;
  // Takarenkaalla ohjaus on kevyttä, eikä käsijarru silloin heilauta perää.
  const steer = controls.steer * (1 - 0.35 * smooth(bike.wheelie, 0.2, 0.55));
  updateRide(bike, { ...controls, steer, handbrake: lifting ? 0 : controls.handbrake }, dt, ground);
  if ((air === 0 || bike.flights > flights) && bike.air > 0 && ground.placeAt && Math.abs(ground.placeAt(bike).u) > EDGE.from) bike.rise = Math.min(bike.rise, EDGE.rise);

  let hit = 0;
  if (bike.flights > flights) {
    hit = bike.landing;
    // Takapyörä edellä tullut pyörä jatkaa sen varassa, kunnes keula putoaa.
    bike.wheelie = clamp(tilt - bike.tilt, 0, 0.45);
    bike.wheelieRate = 0;
  } else if (air === 0 && bike.air > 0 && bike.wheelie > 0) {
    bike.tilt += bike.wheelie; // keula pystyssä huulelta lähtenyt pyörä jää samaan asentoon
    bike.wheelie = bike.wheelieRate = 0;
  }
  const steps = Math.ceil(dt / MAX_STEP);
  for (let i = 0; i < steps; i++) {
    stepWheelie(bike, controls, lifting, dt / steps);
    stepSprings(bike, ground, i === 0 ? hit : 0, dt / steps);
  }
  // Etupyörä pyörii maan mukana ja ilmassa vapaasti.
  if (bike.air === 0 && bike.wheelie < 0.05) bike.frontRoll = bike.speed / WHEEL;
  bike.frontSpin = (bike.frontSpin - (bike.frontRoll ?? 0) * dt) % (Math.PI * 16);
  const sin = Math.sin(bike.heading) * bike.handling.springs.front;
  const cos = Math.cos(bike.heading) * bike.handling.springs.front;
  const rut = bike.air > 0 || !ground.rutAt ? 0 : (ground.rutAt(bike.x - sin, bike.z - cos) + ground.rutAt(bike.x + sin, bike.z + cos)) / 2;
  bike.dip += (rut - bike.dip) * (1 - Math.exp(-18 * dt));
}
