/**
 * Auton ajomalli ilman piirtoa: pyörämalli, jossa etu- ja takarenkailla on oma pitonsa.
 * Yksiköt: metri, sekunti, radiaani. Suunta 0 osoittaa -z:aan, ja positiivinen kulma kääntää vasemmalle.
 * Voimat on jaettu auton massalla, joten ne ovat suoraan kiihtyvyyksiä (m/s²).
 */
export const WHEEL_RADIUS = 0.33;
export const TOP_SPEED = 52;

const WHEELBASE = 2.7;
const AXLE = WHEELBASE / 2;
const TRACK = 0.775; // pyörän etäisyys keskilinjasta
export const YAW_INERTIA = 1.9; // hitausmomentti massaa kohti (m²)

const ENGINE = 8.5;
const BRAKE = 12;
const HANDBRAKE = 4.5;
const REVERSE_ACCELERATION = 4;
const REVERSE_SPEED = 9;
const ROLLING_DRAG = 0.9;

const FRONT_GRIP = 5.3;
const REAR_GRIP = 5.9;
const TYRE_STIFFNESS = 15;
const TYRE_SHAPE = 1.4;
const HANDBRAKE_GRIP = 0.35; // takarenkaiden sivuttaispidosta jäljellä, kun ne lukittuvat
const POWER_SLIDE = 0.42; // kuinka paljon kaasu vie takapitoa, kun auto jo luisuu

// Kaasu ja ohjaus pohjassa takarenkaat alkavat sutia, ja auto lähtee luisuun ilman käsijarrua.
const WHEELSPIN_GRIP_LOSS = 0.62;
const WHEELSPIN_RISE = 3.5; // 1/s; lyhyt ohjausliike ei vielä irrota takapäätä
const WHEELSPIN_FALL = 5;

const MAX_STEER = 0.6;
const STEER_RATE = 7;
const STEER_MARGIN = 0.1; // sallittu eturenkaan sortokulma täydellä ohjauksella
const COUNTER_STEER = 0.92; // etupyörät hakeutuvat itse kulkusuuntaan, kuten oikeassa driftiautossa

// Vakauttaja: näppäimistöllä ei ehdi vastaohjata, joten luisukulma hakeutuu ohjauksen ja kaasun määräämään arvoon.
const DRIFT_DEEP = 0.75; // kaasu tai käsijarru + ohjaus sisäkaarteeseen
const DRIFT_HOLD = 0.42; // kaasu ilman ohjausta
const DRIFT_COAST = 0.25; // ohjaus ilman kaasua
const DRIFT_DRAG = 0.18; // luisu syö vauhtia, joten drifti asettuu mutkiin sopivaan nopeuteen
const DRIFT_SPRING = 9;
const DRIFT_DAMPING = 5;
const DRIFT_FADE = 1.2; // kuinka nopeasti vakautus hellittää, kun renkaat taas pitävät (1/s)

const IMPACT_FADE = 7; // 1/s
const MAX_STEP = 1 / 120;

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const smoothstep = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const approach = (value, target, amount) =>
  value < target ? Math.min(value + amount, target) : Math.max(value - amount, target);

/** Renkaan sivuvoima: kasvaa sortokulman mukana huippuun ja laskee sen jälkeen loivasti. */
const tyreForce = (slip, grip) => -grip * Math.sin(TYRE_SHAPE * Math.atan(TYRE_STIFFNESS * slip));

export function createVehicle({ x = 0, z = 0, heading = 0 } = {}) {
  return {
    x,
    z,
    heading,
    speed: 0, // nopeus keulan suuntaan
    sideSpeed: 0, // nopeus vasemmalle
    yawRate: 0,
    steer: 0,
    driftAngle: 0, // kulkusuunnan ja keulan välinen kulma
    rearSlip: 0, // takarenkaiden sortokulma
    wheelspin: 0, // takarenkaiden sutiminen kaasulla mutkassa, 0–1
    stability: 0, // driftin vakautuksen voimakkuus 0–1
    frontSlide: 0, // kuinka paljon renkaat raapivat asfalttia, 0–1
    rearSlide: 0,
    frontSpin: 0,
    rearSpin: 0,
    acceleration: 0,
    lateral: 0,
    impact: 0, // viimeisimmän törmäyksen voima (m/s), hiipuu nopeasti
  };
}

function longitudinalForce(car, { throttle, brake, handbrake }, dt) {
  const { speed } = car;
  // Hidastava voima ei saa kääntää auton suuntaa yhden askeleen aikana.
  const slow = (force) => (approach(speed, 0, force * dt) - speed) / dt;

  let force = 0;
  if (throttle > 0) {
    force += speed < -0.1 ? slow(BRAKE * throttle) : ENGINE * throttle * (1 - (speed / TOP_SPEED) ** 2);
  }
  if (brake > 0) {
    if (speed > 0.1) force += slow(BRAKE * brake);
    else if (throttle === 0) force += (approach(speed, -REVERSE_SPEED, REVERSE_ACCELERATION * brake * dt) - speed) / dt;
  }
  if (handbrake > 0) force += slow(HANDBRAKE * handbrake);
  else if (throttle === 0 && brake === 0) force += slow(ROLLING_DRAG + Math.abs(speed) * 0.04);
  return force;
}

function updateSteering(car, input, dt) {
  const { speed, sideSpeed, yawRate } = car;
  const cornering = Math.atan((WHEELBASE * (FRONT_GRIP + REAR_GRIP)) / Math.max(speed ** 2, 1));
  const limit = Math.min(MAX_STEER, cornering + STEER_MARGIN);

  const travel = speed > 1 ? Math.atan2(sideSpeed + AXLE * yawRate, speed) : 0;
  const assist = COUNTER_STEER * smoothstep(speed, 4, 9) * smoothstep(Math.abs(car.rearSlip), 0.06, 0.2);

  const target = clamp(travel * assist + input * limit, -MAX_STEER, MAX_STEER);
  car.steer += (target - car.steer) * (1 - Math.exp(-STEER_RATE * dt));
}

/** Luisukulma, johon auto pyrkii. Vastaohjaus ja kaasun nosto oikaisevat auton. */
function targetDrift({ driftAngle }, { throttle, handbrake, steer }) {
  const side = Math.sign(driftAngle);
  const inward = -side * steer;
  const power = Math.max(throttle, handbrake);
  if (inward < 0) return 0;
  // Ilman ohjausta kulma hiipuu hitaasti eikä heilahda vastakkaiselle puolelle.
  const hold = Math.min(DRIFT_HOLD, Math.abs(driftAngle) * 0.85);
  const held = hold + (DRIFT_DEEP - hold) * inward;
  return side * (power * held + (1 - power) * DRIFT_COAST * inward);
}

function step(car, controls, dt) {
  const { throttle, handbrake } = controls;
  updateSteering(car, controls.steer, dt);

  const { speed, sideSpeed, yawRate, steer } = car;
  const reference = Math.max(Math.abs(speed), 1);
  const direction = speed < 0 ? -1 : 1;
  const frontSlip = Math.atan2(sideSpeed + AXLE * yawRate, reference) - steer * direction;
  const rearSlip = Math.atan2(sideSpeed - AXLE * yawRate, reference);

  const sliding = smoothstep(Math.abs(rearSlip), 0.1, 0.35);
  const spinning = throttle * smoothstep(Math.abs(controls.steer), 0.5, 1) * smoothstep(speed, 6, 9);
  car.wheelspin = approach(car.wheelspin, spinning, (spinning > car.wheelspin ? WHEELSPIN_RISE : WHEELSPIN_FALL) * dt);
  const breakaway = WHEELSPIN_GRIP_LOSS * smoothstep(car.wheelspin, 0.4, 1) * (1 - sliding);
  const rearGrip = REAR_GRIP * (1 - POWER_SLIDE * throttle * sliding - breakaway) * (1 - (1 - HANDBRAKE_GRIP) * handbrake);

  // Hiljaisessa vauhdissa ja peruuttaessa renkaat vain vierivät: silloin käytetään tarkkaa vierintämallia.
  const total = Math.hypot(speed, sideSpeed);
  const dynamic = smoothstep(total, 2, 5) * (speed > 0 ? 1 : smoothstep(Math.abs(sideSpeed), 1.5, 4));

  const front = tyreForce(frontSlip, FRONT_GRIP) * dynamic;
  const rear = tyreForce(rearSlip, rearGrip) * dynamic;
  const drive = longitudinalForce(car, controls, dt);

  const scrub = speed > 0 ? DRIFT_DRAG * speed * Math.abs(Math.sin(car.driftAngle)) : 0;

  let nextSpeed = speed + (drive - scrub - front * Math.sin(steer) + yawRate * sideSpeed) * dt;
  let nextSide = sideSpeed + (front * Math.cos(steer) + rear - yawRate * speed) * dt;
  let nextYaw = yawRate + ((AXLE * (front * Math.cos(steer) - rear)) / YAW_INERTIA) * dt;

  const pathRate = (front + rear) / Math.max(total, 3);
  const stabilise = DRIFT_SPRING * (car.driftAngle - targetDrift(car, controls)) + DRIFT_DAMPING * (pathRate - yawRate);
  car.stability = Math.max(smoothstep(Math.abs(rearSlip), 0.12, 0.3) * dynamic, car.stability - DRIFT_FADE * dt, 0);
  if (speed > 0) nextYaw += stabilise * car.stability * dt;

  const rollingYaw = (nextSpeed * Math.tan(steer)) / WHEELBASE;
  const settle = (1 - dynamic) * (1 - Math.exp(-20 * dt));
  nextYaw += (rollingYaw - nextYaw) * settle;
  nextSide += (rollingYaw * AXLE - nextSide) * settle;

  car.speed = nextSpeed;
  car.sideSpeed = nextSide;
  car.yawRate = nextYaw;
  car.rearSlip = rearSlip * dynamic;
  car.driftAngle = total > 3 && nextSpeed > 0 ? Math.atan2(nextSide, nextSpeed) : 0;

  // Lukkojarrutus raapii kaikilla renkailla, luisu ja käsijarru takarenkailla.
  const moving = smoothstep(total, 2, 7);
  const braking = speed > 0 ? 0.5 * controls.brake * moving : 0;
  car.frontSlide = braking;
  car.rearSlide = Math.max(braking, 0.8 * handbrake * moving, smoothstep(Math.abs(rearSlip), 0.15, 0.45) * dynamic);

  car.heading += nextYaw * dt;
  const velocity = velocityOf(car);
  car.x += velocity.x * dt;
  car.z += velocity.z * dt;

  // Korin liikkeitä varten tasoitetut kiihtyvyydet
  const smooth = 1 - Math.exp(-10 * dt);
  car.acceleration += (drive - car.acceleration) * smooth;
  car.lateral += (front + rear + rollingYaw * nextSpeed * (1 - dynamic) - car.lateral) * smooth;

  const turn = Math.PI * 2;
  const wheelspin = 1 + 0.8 * throttle * sliding;
  car.frontSpin = (car.frontSpin - (nextSpeed / WHEEL_RADIUS) * dt) % turn;
  car.rearSpin = (car.rearSpin - (nextSpeed / WHEEL_RADIUS) * wheelspin * (1 - handbrake) * dt) % turn;
}

/** Pyörien paikat maailmassa. */
export function wheelPositions({ x, z, heading }) {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  return [[AXLE, -TRACK], [AXLE, TRACK], [-AXLE, -TRACK], [-AXLE, TRACK]].map(([ahead, right]) => ({
    x: x - sin * ahead + cos * right,
    z: z - cos * ahead - sin * right,
    front: ahead > 0,
  }));
}

/** Auton nopeus maailman akseleilla. */
export function velocityOf({ heading, speed, sideSpeed }) {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  return { x: -sin * speed - cos * sideSpeed, z: -cos * speed + sin * sideSpeed };
}

/** Edistää ajomallia lyhyin askelin, jotta ajotuntuma ei riipu ruudunpäivityksestä. */
export function updateVehicle(car, controls, dt, barriers = null) {
  const steps = Math.ceil(dt / MAX_STEP);
  for (let i = 0; i < steps; i++) {
    step(car, controls, dt / steps);
    car.impact *= Math.exp((-IMPACT_FADE * dt) / steps);
    barriers?.collide(car, dt / steps);
  }
}
