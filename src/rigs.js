import * as THREE from 'three';
import { TAIL_LIGHTS, findParts, placeCar, poseParts } from './carParts.js';
import { HEAD_PLACE } from './headlights.js';
import { findRider, poseRider } from './riderPose.js';

/**
 * Ajoneuvon näkyvä puoli id:n mukaan. Auto on oletus. Muilla ajoneuvoilla (rides.js) on oma:
 *   find(model)               liikkuvat osat kerran mallin latauksen jälkeen; body kantaa takavalot
 *   place(object, vehicle)    paikka ja kaltevuus maailmassa
 *   pose(parts, vehicle)      osien asennot joka kuvassa
 *   tailLights, headlight     valojen paikat, shadow [leveys, pituus] pehmeä varjo alla
 */
const CAR = { find: findParts, place: placeCar, pose: poseParts, tailLights: TAIL_LIGHTS, headlight: HEAD_PLACE, shadow: [3, 5.9] };

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const LUG_STEP = 0.166; // m; näin pitkän matkan jälkeen telamatto näyttää taas samalta
const SKI_X = 0.52;
const SKI_TRAVEL = [-0.10, 0.16]; // suksien jousto (m)

function findSled(model) {
  const get = (name) => model.getObjectByName(name);
  const chassis = new THREE.Group();
  chassis.name = 'Chassis';
  const parts = ['Body', 'Bars', 'LinkL', 'LinkR', 'Rider'].map(get);
  const belts = [];
  get('Track').traverse((object) => {
    if (object.morphTargetInfluences) belts.push(object);
  });
  model.add(chassis);
  chassis.add(...parts);
  const rest = (name) => ({ object: get(name), at: get(name).position.clone(), turn: get(name).quaternion.clone() });
  return {
    body: chassis, belts, rider: findRider(model), bars: rest('Bars'),
    skis: [[-1, 'L'], [1, 'R']].map(([side, name]) => ({ side, ski: rest(`Ski${name}`), arm: rest(`Link${name}`) })),
    pose: { rise: 0, shift: 0, bow: 0, squat: 0, time: 0, x: null, z: null },
  };
}

const spin = new THREE.Quaternion();
const [AXIS_X, AXIS_Y, AXIS_Z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

/** Kelkka: runko joustaa ja kallistuu, sukset seuraavat maata ja kuljettaja tekee työtä painollaan. */
function poseSled(parts, sled) {
  const { body, belts, rider, bars, skis, pose } = parts;
  const air = sled.air ?? 0;
  const flying = smoothstep(air, 0.02, 0.35);
  const squat = clamp(sled.squat ?? 0, -0.2, 0.13);
  const speed = Math.hypot(sled.speed, sled.sideSpeed);
  // Kuvan pituus arvioidaan kuljetusta matkasta: sama asento lasketaan myös uusinnassa.
  const moved = pose.x === null ? 1 : Math.min(Math.hypot(sled.x - pose.x, sled.z - pose.z), 2);
  const dt = clamp(speed > 1 ? moved / speed : 1 / 60, 0.004, 0.05);
  [pose.x, pose.z] = [sled.x, sled.z];
  const ease = (rate) => 1 - Math.exp(-rate * dt);

  // Runko painuu jousille, nousee keulasta kiihdytyksessä ja kallistuu ulospäin.
  const roll = clamp(sled.roll, -14, 14);
  body.position.y = squat * 0.75 + flying * 0.05;
  body.rotation.x = clamp(sled.pitch * 0.006, -0.05, 0.07) - squat * 0.25;
  body.rotation.z = -roll * 0.0075 * (1 - flying);

  for (const { side, ski, arm } of skis) {
    // Ulkokaarteen suksi painuu kasaan, ilmassa sukset roikkuvat.
    const load = side * roll * 0.006 * (1 - flying);
    const lift = clamp(-body.position.y * 0.2 + load * 0.3 - flying * 0.085, ...SKI_TRAVEL);
    ski.object.position.copy(ski.at);
    ski.object.position.y += lift;
    ski.object.quaternion.setFromAxisAngle(AXIS_Y, sled.steer).multiply(spin.setFromAxisAngle(AXIS_X, flying * 0.16)).multiply(ski.turn);
    // Tukivarsi osoittaa suksen jalkaan, joka liikkuu runkoon nähden.
    const reach = SKI_X - 0.04 - Math.abs(arm.at.x);
    const drop = lift - body.position.y - side * SKI_X * body.rotation.z;
    arm.object.quaternion.setFromAxisAngle(AXIS_Z, side * Math.atan2(drop, reach)).multiply(arm.turn);
  }
  bars.object.quaternion.setFromAxisAngle(AXIS_Y, sled.steer * 0.9).multiply(bars.turn);

  const along = (((-sled.rearSpin * 0.33) / LUG_STEP) % 1 + 1) % 1;
  for (const belt of belts) belt.morphTargetInfluences[0] = along;

  if (!rider) return;
  // Kuljettaja nousee seisomaan ilmassa ja kovassa menossa epätasaisella, ja jalat ottavat alastulon vastaan.
  const hit = clamp((sled.landing ?? 0) / 9, 0, 1);
  const stand = Math.max(flying, 0.45 * clamp(Math.abs(sled.driftAngle) * 1.6, 0, 1), 0.5 * clamp((sled.powder ?? 0) * speed / 14, 0, 1));
  const crouch = Math.max(hit, clamp(-squat / 0.2, 0, 1) * 0.6);
  pose.rise += (lerp(stand * 0.27, 0.02, crouch) - pose.rise) * ease(crouch > 0.3 ? 16 : 7);
  const wanted = clamp(-roll * 0.021 + sled.driftAngle * 0.05, -0.27, 0.27); // paino mutkan sisäpuolelle
  pose.shift += (wanted - pose.shift) * ease(7);
  const bow = 0.10 + 0.20 * flying + 0.34 * crouch + 0.10 * clamp(speed / 30, 0, 1) - clamp(sled.pitch * 0.012, -0.12, 0.12) + 0.5 * pose.rise;
  pose.bow += (bow - pose.bow) * ease(9);
  poseRider(rider, {
    rise: pose.rise,
    shift: pose.shift * 0.8,
    ahead: 0.03 + 0.16 * (pose.rise / 0.27),
    lean: pose.shift * 1.35,
    bow: pose.bow,
    look: clamp(sled.steer * 0.7 + sled.driftAngle * 0.6, -0.6, 0.6),
    level: clamp(-Math.atan(sled.climb) * 0.5, -0.3, 0.3),
    grip: { pivot: bars.at, turn: sled.steer * 0.9 },
  });
}

const SLED = {
  find: findSled,
  place(object, sled) {
    // Irtolumessa kelkka uppoaa hieman.
    object.position.set(sled.x, sled.y - 0.09 * (sled.powder ?? 0) * (sled.air > 0 ? 0 : 1), sled.z);
    object.rotation.set(Math.atan(sled.climb), sled.heading, -Math.atan(sled.bank));
  },
  pose: poseSled,
  tailLights: [-0.05, 0.05].map((x) => new THREE.Vector3(x, 0.804, 1.09)),
  headlight: new THREE.Vector3(0, 0.7, -1.35),
  shadow: [1.9, 3.7],
  /** Pehmeä varjo hiipuu ilmassa. */
  ground: (sled) => 0.6 * (1 - smoothstep(sled.air ?? 0, 0.02, 0.7)),
};

const RIGS = { kelkka: SLED };
export const rigOf = (id) => RIGS[id] ?? CAR;
