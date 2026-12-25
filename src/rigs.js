import * as THREE from 'three';
import { TAIL_LIGHTS, findParts, placeCar, poseParts } from './carParts.js';
import { HEAD_PLACE } from './headlights.js';
import { findRider, poseRider } from './riderPose.js';
import { poseSurfer } from './surferPose.js';

/**
 * Ajoneuvon näkyvä puoli id:n mukaan. Auto on oletus. Muilla ajoneuvoilla (rides.js) on oma:
 *   find(model)               liikkuvat osat kerran mallin latauksen jälkeen; body kantaa takavalot
 *   place(object, vehicle)    paikka ja kaltevuus maailmassa
 *   pose(parts, vehicle)      osien asennot joka kuvassa
 *   tailLights, headlight     valojen paikat (tyhjä ja null, jos valoja ei ole), shadow [leveys, pituus] pehmeä varjo alla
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
const up = new THREE.Vector3();
/** Takavoltti pyörii ajoneuvon ja kuljettajan yhteisen keskikohdan (middle, m) ympäri. */
function flipOver(object, { flipX = 0, flipY = 1 }, middle) {
  if (flipY > 0.9999) return;
  up.set(0, middle, 0).applyQuaternion(object.quaternion);
  object.position.add(up);
  object.rotateX(Math.atan2(flipX, flipY));
  up.set(0, middle, 0).applyQuaternion(object.quaternion);
  object.position.sub(up);
}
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
  const flipping = 1 - smoothstep(sled.flipY ?? 1, -0.2, 0.9); // voltissa kuljettaja painautuu kelkkaan
  const crouch = Math.max(hit, clamp(-squat / 0.2, 0, 1) * 0.6, 0.8 * flipping);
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
    const { whip = 0 } = sled;
    // Whipissä perä heittää sivulle ja kelkka kallistuu samalla kyljelleen.
    object.rotation.set(Math.atan(sled.climb), sled.heading + whip, -Math.atan(sled.bank) + whip * 0.55);
    flipOver(object, sled, 0.8);
  },
  pose: poseSled,
  tailLights: [-0.05, 0.05].map((x) => new THREE.Vector3(x, 0.804, 1.09)),
  headlight: new THREE.Vector3(0, 0.7, -1.35),
  shadow: [1.9, 3.7],
  /** Pehmeä varjo hiipuu ilmassa. */
  ground: (sled) => 0.6 * (1 - smoothstep(sled.air ?? 0, 0.02, 0.7)),
};

const RAKE = THREE.MathUtils.degToRad(27);
const STEERING = new THREE.Vector3(0, Math.cos(RAKE), Math.sin(RAKE)); // ohjausakseli kallistuu taaksepäin
const BASE = 1.482; // akseliväli (m)
const REAR = 0.74; // takapyörän kosketuskohta keskeltä (m)
const ARM = 0.575; // takahaarukan pituus (m)
const MOST_LEAN = 0.84; // rad

/**
 * Pyörän osat sisäkkäin: Chassis kallistuu renkaiden kosketusviivan ympäri, Sprung on jousien varassa, Steer kiertyy
 * ohjausakselin ympäri ja Slide liukuu haarukan suuntaan etupyörän kanssa.
 */
function findBike(model) {
  const get = (name) => model.getObjectByName(name);
  const group = (name, at = null) => {
    const object = new THREE.Group();
    object.name = name;
    if (at) object.position.copy(at);
    return object;
  };
  const [body, bars, fork, arm, figure] = ['Body', 'Bars', 'ForkLow', 'Arm', 'Rider'].map(get);
  const [chassis, sprung, steer, slide, swing] = [group('Chassis'), group('Sprung'), group('Steer', bars.position), group('Slide'), group('Swing', arm.position)];
  const inside = (parent, ...objects) => objects.forEach((object) => {
    object.position.sub(parent.position);
    parent.add(object);
  });
  const wheels = ['WheelF', 'WheelR'].map((name) => ({ object: get(name), rest: get(name).quaternion.clone() }));
  const rider = findRider(model);
  const pivot = bars.position.clone();
  inside(steer, bars, fork, wheels[0].object);
  slide.add(fork, wheels[0].object);
  inside(swing, arm, wheels[1].object);
  steer.add(slide);
  sprung.add(body, steer, swing, figure);
  chassis.add(sprung);
  model.add(chassis);
  return {
    body: chassis, sprung, steer, slide, swing, wheels, rider, pivot,
    pose: { lean: 0, rise: 0, shift: 0, bow: 0, ahead: 0, leg: 0, x: null, z: null },
  };
}

/** Pyörä: kallistuu kaarteeseen, jouset elävät ja kuljettaja seisoo, istuu ja ojentaa jalan tilanteen mukaan. */
function poseBike(parts, bike) {
  const { body, sprung, steer, slide, swing, wheels, rider, pivot, pose } = parts;
  const { wheelie = 0, fork = 0, shock = 0 } = bike;
  const flying = smoothstep(bike.air ?? 0, 0.02, 0.3);
  const speed = Math.hypot(bike.speed, bike.sideSpeed);
  const moved = pose.x === null ? 1 : Math.min(Math.hypot(bike.x - pose.x, bike.z - pose.z), 2);
  const dt = clamp(speed > 1 ? moved / speed : 1 / 60, 0.004, 0.05); // sama asento myös uusinnassa
  const fresh = pose.x === null || moved >= 2;
  [pose.x, pose.z] = [bike.x, bike.z];
  const ease = (rate) => (fresh ? 1 : 1 - Math.exp(-rate * dt));

  // Kallistus tasapainottaa kaarrevoiman, ja vallin kaltevuus on jo koko ajoneuvon asennossa (place).
  const ground = Math.atan(bike.bank);
  const most = MOST_LEAN * (0.45 + 0.55 * smoothstep(speed, 5, 13)); // hiljaa pyörä pysyy pystymmässä
  const wanted = clamp(Math.atan(bike.roll / 9.8) * 1.04 + 0.6 * ground, -most, most) + 0.4 * ground;
  pose.lean += ((flying > 0.5 ? pose.lean * 0.6 : wanted) - pose.lean) * ease(flying > 0.5 ? 3 : 10);
  body.rotation.set(wheelie, 0, pose.lean, 'ZYX');
  // Keulan nousu kiertyy takapyörän kosketuskohdan ympäri.
  body.position.set(0, REAR * Math.sin(wheelie), REAR * (1 - Math.cos(wheelie)));
  body.position.x = -Math.sin(pose.lean) * body.position.y;
  body.position.y *= Math.cos(pose.lean);

  sprung.position.y = -(fork + shock) / 2;
  sprung.rotation.x = Math.atan((shock - fork) / BASE);
  // Luisussa etupyörä osoittaa menosuuntaan, ja jyrkässä kallistuksessa ohjauskulma jää pieneksi.
  const turned = clamp(bike.steer * (1 - 0.5 * Math.abs(pose.lean)) + bike.driftAngle * 0.75 * (1 - flying), -0.7, 0.7);
  steer.quaternion.setFromAxisAngle(STEERING, turned);
  slide.position.copy(STEERING).multiplyScalar(clamp(fork, -0.12, 0.2) / Math.cos(RAKE));
  swing.rotation.x = -Math.asin(clamp(shock / ARM, -0.35, 0.4));
  [bike.frontSpin, bike.rearSpin].forEach((angle, i) => {
    wheels[i].object.quaternion.setFromAxisAngle(AXIS_X, angle).multiply(wheels[i].rest);
  });

  if (!rider) return;
  const hit = clamp((bike.landing ?? 0) / 10, 0, 1);
  const rough = clamp((bike.powder ?? 0) * speed / 12 + (Math.abs(bike.forkRate ?? 0) + Math.abs(shock) * 6) * 0.22, 0, 1);
  const corner = clamp((Math.abs(bike.roll) - 5) / 4.5, 0, 1) * (1 - flying) * smoothstep(speed, 3, 6);
  const crouch = Math.max(hit, clamp((shock - 0.07) / 0.12, 0, 1) * 0.8);
  const quick = smoothstep(speed, 9, 17);
  const stand = Math.max(flying, 0.85 * rough, 0.62 * quick) * (1 - 0.95 * corner) * (1 - 0.6 * smoothstep(wheelie, 0.15, 0.45));
  pose.rise += (lerp(stand * 0.25, 0.03, crouch) - pose.rise) * ease(crouch > 0.3 ? 15 : 7);
  const inner = Math.sign(bike.roll); // plus on vasemmalle
  // Vartalo jää pystympään kuin pyörä: paino ulommalla tapilla.
  pose.shift += (clamp(inner * corner * 0.075 + bike.roll * 0.0012, -0.1, 0.1) - pose.shift) * ease(7);
  pose.leg += (inner * smoothstep(corner, 0.45, 1) * (1 - smoothstep(speed, 19, 24)) - pose.leg) * ease(8);
  const push = clamp(bike.pitch * 0.011, -0.1, 0.12);
  pose.ahead += ((0.10 * corner + 0.04 + 0.45 * pose.rise + push * (1 - flying) - 0.22 * smoothstep(wheelie, 0.1, 0.5)) - pose.ahead) * ease(6);
  const bow = 0.02 + 0.10 * corner + 0.30 * crouch + 1.35 * pose.rise + push * 1.4 - 0.15 * smoothstep(wheelie, 0.1, 0.5);
  pose.bow += (bow - pose.bow) * ease(9);
  const leg = Math.abs(pose.leg);
  const foot = [-Math.sign(pose.leg) * 0.20 * leg, (-0.02 + 0.10 * Math.sin(Math.PI * leg)) * leg, -0.47 * leg];
  poseRider(rider, {
    rise: pose.rise,
    shift: pose.shift,
    ahead: pose.ahead,
    lean: pose.shift * 3.4 + (bike.whip ?? 0),
    bow: pose.bow,
    look: clamp(turned * 0.5 + bike.steer * 0.7, -0.6, 0.6),
    level: clamp(-Math.atan(bike.climb) * 0.5 - wheelie * 0.8, -0.5, 0.3),
    grip: { pivot, turn: turned, axis: STEERING },
    feet: leg > 0.01 ? { [pose.leg > 0 ? 'L' : 'R']: foot } : null,
  });
}

const MOTOCROSS = {
  find: findBike,
  /** Renkaat ovat uran pohjalla ja painuvat pehmeään hiekkaan. */
  place(object, bike) {
    const sunk = (bike.dip ?? 0) - 0.045 * (bike.powder ?? 0);
    object.position.set(bike.x, bike.y + (bike.air > 0 ? 0 : sunk), bike.z);
    object.rotation.set(Math.atan(bike.climb), bike.heading, -Math.atan(bike.bank));
  },
  pose: poseBike,
  tailLights: [],
  headlight: null,
  shadow: [1.0, 2.7],
  ground: (bike) => 0.7 * (1 - smoothstep(bike.air ?? 0, 0.02, 0.6)),
};

function findSurf(model) {
  const [board, figure] = ['Board', 'Rider'].map((name) => model.getObjectByName(name));
  const chassis = new THREE.Group();
  chassis.name = 'Chassis';
  chassis.add(board, figure);
  model.add(chassis);
  return {
    body: chassis, board, figure, rider: findRider(model),
    pose: { rail: 0, lean: 0, crouch: 0.5, twist: 0.5, spread: 0.6, tube: 0, shift: 0, arms: 0, pump: 0, x: null, z: null },
  };
}

/** Lauta kallistuu reunalleen, ja surffaaja pysyy tasapainossa: paino on seinämän ja kaarrevoiman mukaan jalkojen päällä. */
function poseSurf(parts, surf) {
  const { body, board, figure, rider, pose } = parts;
  const { tube = 0, fall = 0 } = surf;
  const speed = Math.hypot(surf.speed, surf.sideSpeed);
  const moved = pose.x === null ? 1 : Math.min(Math.hypot(surf.x - pose.x, surf.z - pose.z), 2);
  const dt = clamp(speed > 1 ? moved / speed : 1 / 60, 0.004, 0.05); // sama asento myös uusinnassa
  const fresh = pose.x === null || moved >= 2;
  [pose.x, pose.z] = [surf.x, surf.z];
  const ease = (rate) => (fresh ? 1 : 1 - Math.exp(-rate * dt));
  const follow = (name, wanted, rate) => { pose[name] += (wanted - pose[name]) * ease(rate); };

  const flying = smoothstep(surf.air ?? 0, 0.02, 0.25);
  const [indy, method] = [Math.max(surf.grab ?? 0, 0), Math.max(-(surf.grab ?? 0), 0)];
  const flipping = 1 - smoothstep(surf.flipY ?? 1, -0.2, 0.9); // voltissa mennään kerälle
  const tucked = Math.max(indy, method, 0.9 * flipping);
  const wall = -Math.atan(surf.bank); // seinämän kaltevuus laudan alla, plus nousee oikealle
  const force = clamp(Math.atan(surf.roll / 9.8), -0.85, 0.85) * (1 - flying); // plus on kaarre vasemmalle
  const carve = clamp(Math.abs(surf.roll) / 11 + Math.abs(surf.driftAngle) * 0.7, 0, 1) * (1 - flying);
  follow('rail', force * 0.62 - 0.22 * wall, 9);
  body.rotation.set(0.05 + 0.10 * carve, 0, pose.rail, 'ZYX');
  // Lauta liukuu reunansa varassa: kallistuessa se nousee sen verran, ettei reuna uppoa kokonaan.
  body.position.y = 0.10 * Math.abs(Math.sin(pose.rail)) - 0.05 + 0.02 * smoothstep(speed, 5, 14);

  const hit = clamp((surf.landing ?? 0) / 8, 0, 1);
  pose.pump = (pose.pump + (speed * dt) / 7.5) % 1;
  const pump = 0.13 * Math.sin(pose.pump * Math.PI * 2) * (surf.throttle ?? 0) * (1 - carve) * (1 - tube) * (1 - flying);
  follow('tube', tube, 5);
  follow('crouch', clamp(0.30 + 0.34 * smoothstep(speed, 8, 17) + 0.28 * carve + 0.5 * hit + 0.42 * pose.tube + 0.2 * flying + 0.4 * tucked + pump, 0, 1.05), hit > 0.3 ? 16 : 8);
  // Maailmassa pystysuora vartalo on laudan päällä sitä vinommassa, mitä jyrkempi seinämä on.
  follow('lean', clamp((wall + pose.rail) * 0.72 - force * 0.85, -0.6, 0.72), 9);
  // Keula ylös: rinta avautuu ylös harjaa kohti. Alas: hartiat kiertyvät rantaan.
  follow('twist', clamp(0.62 + 1.5 * clamp(force, -0.4, 0.4) + surf.driftAngle * 0.35 - 0.25 * pose.tube, -0.1, 1.35), 7);
  follow('spread', clamp(0.35 + 0.65 * carve + 0.5 * flying - 0.3 * pose.tube, 0, 1), 6);
  follow('arms', clamp(force * 0.5 + surf.driftAngle * 0.2, -0.4, 0.4), 6);
  follow('shift', 0.07 * carve + 0.05 * pose.tube - 0.05 * smoothstep(speed, 10, 17) * (1 - carve), 6);

  // Kaatuminen: lauta pyörähtää ja surffaaja katoaa hetkeksi kuohuun, sitten hän on taas kyykyssä kannella.
  const under = smoothstep(fall, 0.15, 0.45);
  const tumble = fall > 0 ? under * (1.5 - Math.min(fall, 1.5)) * 5 : 0;
  board.rotation.set(under * 0.5 * Math.sin(tumble * 1.3), under * 0.6 * Math.sin(tumble), under * Math.sin(tumble * 0.8) * 1.4);
  board.position.y = -0.35 * under + 0.5 * under * Math.max(Math.sin(tumble), 0);
  figure.position.set(-0.6 * under, -1.5 * under, 0.5 * under);
  figure.rotation.set(under * 1.1 * Math.sin(tumble * 0.9), under * tumble * 0.5, -under * 1.2);
  if (!rider) return;
  const rise = smoothstep(fall, 0, 0.3);
  poseSurfer(rider, {
    crouch: lerp(pose.crouch, 1.05, rise),
    lean: pose.lean,
    shift: pose.shift,
    bow: 0.18 + 0.38 * pose.crouch + 0.25 * pose.tube + 0.15 * hit + 0.3 * indy - 0.35 * method,
    twist: pose.twist,
    look: clamp(1.25 + 0.5 * force + 0.25 * surf.driftAngle, 0.5, 1.7),
    level: (wall + pose.rail) * 0.8, // pää pysyy pystyssä maailmaan nähden
    spread: pose.spread,
    lift: { L: 0.02 + pose.arms * 0.5 + 0.12 * pose.tube, R: 0.06 - pose.arms * 0.5 },
    hands: {
      R: indy > 0.02 ? [0.255, 0.10, 0.02, indy] : [0.66, 0.42 + 0.05 * Math.sin(pose.pump * 12.6), 0.42, pose.tube], // käsi varvasreunassa (Indy), putkessa seinämässä
      L: method > 0.02 ? [-0.255, 0.10, -0.22, method] : [0.30, 0.86, -0.86, 0.7 * pose.tube],
    },
  });
}

const MIDDLE = 0.75; // m; surffaajan keskikohta laudasta
const SURF = {
  find: findSurf,
  place(object, surf) {
    object.position.set(surf.x, surf.y, surf.z);
    // Pyörähdys ilmassa: lauta kiertyy, mutta sen kaltevuus pysyy lentoradan suuntaisena.
    const { spinX = 0, spinY = 1 } = surf;
    const [climb, bank] = [Math.atan(surf.climb), Math.atan(surf.bank)];
    object.rotation.set(climb * spinY + bank * spinX, surf.heading + Math.atan2(spinX, spinY), climb * spinX - bank * spinY);
    // Voltti pyörii vartalon keskikohdan ympäri eikä laudan.
    flipOver(object, surf, MIDDLE);
  },
  pose: poseSurf,
  tailLights: [],
  headlight: null,
  shadow: [0.9, 2.2],
  ground: (surf) => 0.34 * (1 - smoothstep(surf.air ?? 0, 0.02, 0.6)) * (surf.fall > 0 ? 0 : 1),
};

const RIGS = { kelkka: SLED, motocross: MOTOCROSS, surffi: SURF };
export const rigOf = (id) => RIGS[id] ?? CAR;
