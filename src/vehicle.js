/**
 * Auton ajomalli ilman piirtoa: pyörämalli, jossa etu- ja takarenkailla on oma pitonsa.
 * Yksiköt: metri, sekunti, radiaani. Suunta 0 osoittaa -z:aan, ja positiivinen kulma kääntää vasemmalle.
 * Voimat on jaettu auton massalla, joten ne ovat suoraan kiihtyvyyksiä (m/s²).
 */
export const WHEEL_RADIUS = 0.33;
export const TOP_SPEED = 52; // nopeimman auton huippunopeus

const WHEELBASE = 2.7;
export const AXLE = WHEELBASE / 2;
export const TRACK = 0.775; // pyörän etäisyys keskilinjasta

/** Auton ajettavuus. Autot poikkeavat näistä perusarvoista tiedostossa cars.js. */
export const HANDLING = {
  engine: 8.5, // kiihtyvyys paikaltaan (m/s²)
  topSpeed: 48,
  response: 7, // kuinka nopeasti moottori vastaa kaasuun (1/s)
  boost: 1, // 1 = teho kasvaa tasaisesti, suurempi = turbo herää myöhään ja äkisti
  brake: 12,
  frontGrip: 5.3,
  rearGrip: 5.9,
  yawInertia: 1.9, // hitausmomentti massaa kohti (m²): pieni kääntyy herkästi, suuri rauhallisesti
  steering: 1, // ohjauksen nopeus; vaikuttaa myös näppäimistön pehmennykseen (controls.js)
  weight: 1, // painonsiirron vaikutus pitoon: korkea ja raskas auto siirtää painoa enemmän
  suspension: 1.7, // korin heilahdustaajuus (Hz)
  damping: 0.6, // 1 = kori ei heilahda yli
  lean: 1, // korin näkyvä kallistuminen
  breakaway: 0.66, // takapito, jonka sutiminen vie luisun alussa
  powerSlide: 0.42, // takapito, jonka kaasu vie luisun aikana
  recovery: 3, // kuinka nopeasti takapito palaa (1/s)
  angle: 0.75, // luisukulma täydellä kaasulla ja ohjauksella (rad)
  slideDrag: 0.36, // luisu syö vauhtia, joten drifti asettuu mutkiin sopivaan nopeuteen (1/s)
  settling: 1, // kuinka ripeästi luisu oikenee tai vaihtaa puolta: jäällä perä liukuu pidempään
  handbrake: 4.5, // käsijarrun hidastus (m/s²)
};

const REVERSE_ACCELERATION = 4;
const REVERSE_SPEED = 9;
const ROLLING_DRAG = 0.9;
const GRAVITY = 9.81;

const TYRE_STIFFNESS = 15;
const TYRE_SHAPE = 1.4;
const HANDBRAKE_GRIP = 0.35; // takarenkaiden sivuttaispidosta jäljellä, kun ne lukittuvat
const GRIP_LOSS_RATE = 12; // 1/s; pito katoaa nopeammin kuin palaa

// Painonsiirto: osuus akselin pidosta jokaista korin kiihtyvyyden m/s² kohti
const LOAD_AHEAD = 0.017; // kiihdytys painaa takarenkaita ja jarrutus eturenkaita
const LOAD_ACROSS = 0.012; // mutkassa ulkorenkaat kuormittuvat, ja akselin yhteispito pienenee

// Kaasu ja ohjaus pohjassa takarenkaat alkavat sutia, ja auto lähtee luisuun ilman käsijarrua.
const WHEELSPIN_RISE = 4.5; // 1/s; lyhyt ohjausliike ei vielä irrota takapäätä
const WHEELSPIN_FALL = 5;
const THROTTLE_RELEASE = 9;

const MAX_STEER = 0.6;
const WHEEL_RATE = 24; // etupyörien oma viive
const STEER_MARGIN = 0.1; // sallittu eturenkaan sortokulma täydellä ohjauksella
const COUNTER_STEER = 0.92; // etupyörät hakeutuvat itse kulkusuuntaan, kuten oikeassa driftiautossa

// Vakauttaja: näppäimistöllä ei ehdi vastaohjata, joten luisukulma hakeutuu ohjauksen ja kaasun määräämään arvoon.
const DRIFT_HOLD = 0.42; // kaasu ilman ohjausta
const DRIFT_COAST = 0.25; // ohjaus ilman kaasua
const DRIFT_BRAKE = 0.5; // jarrun osuus täyden kaasun kulmasta
const DRIFT_FAST = 0.8; // kovassa vauhdissa kulma jää loivemmaksi
const DRIFT_TURN = 1.7; // luisun veto mutkan sisään etupitoon verrattuna: ilman sitä auto puskee suoraan, vaikka keula kääntyy
const DRIFT_SPRING = 9;
const DRIFT_LIMIT = 1; // tätä jyrkemmästä kulmasta auto palautetaan jämäkämmin (rad)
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

export function createVehicle({ x = 0, y = 0, z = 0, heading = 0 } = {}, handling = {}) {
  return {
    handling: { ...HANDLING, ...handling },
    x,
    y, // tien pinnan korkeus auton kohdalla
    z,
    heading,
    climb: 0, // tien nousu keulan suuntaan (metriä metrillä)
    bank: 0, // tien nousu vasemmalle
    speed: 0, // nopeus keulan suuntaan
    sideSpeed: 0, // nopeus vasemmalle
    yawRate: 0,
    steer: 0, // etupyörien kulma
    throttle: 0, // moottorin vastaus kaasuun 0…1
    driftAngle: 0, // kulkusuunnan ja keulan välinen kulma
    rearSlip: 0, // takarenkaiden sortokulma
    bite: 1, // takarenkaiden pidosta jäljellä, 0–1; katoaa ja palaa vähitellen
    wheelspin: 0, // takarenkaiden sutiminen kaasulla mutkassa, 0–1
    stability: 0, // driftin vakautuksen voimakkuus 0–1
    frontSlide: 0, // kuinka paljon renkaat raapivat asfalttia, 0–1
    rearSlide: 0,
    frontSpin: 0,
    rearSpin: 0,
    rearRoll: 0, // takapyörien pyörimisnopeus (rad/s), kun sutiminen ja lukkiutuminen lasketaan mukaan
    // Kori jousien varassa: kiihtyvyys (m/s²), jota korin asento vastaa. Paino siirtyy pyörille samaan tahtiin.
    pitch: 0, // + niiaa taakse
    pitchRate: 0,
    roll: 0, // + kiihtyvyys vasemmalle
    rollRate: 0,
    plough: null, // lumivallia kyntävä kulma: { x, z, depth (m), speed (m/s) }
    impact: 0, // viimeisimmän törmäyksen voima (m/s), hiipuu nopeasti
  };
}

function longitudinalForce(car, { throttle, brake, handbrake }, dt) {
  const { speed, handling } = car;
  // Hidastava voima ei saa kääntää auton suuntaa yhden askeleen aikana.
  const slow = (force) => (approach(speed, 0, force * dt) - speed) / dt;

  let force = 0;
  let locked = 0; // renkaita jarruttava osa
  if (throttle > 0) {
    force += speed < -0.1 ? slow(handling.brake * throttle) : handling.engine * car.throttle ** handling.boost * (1 - (speed / handling.topSpeed) ** 2);
  }
  if (brake > 0) {
    if (speed > 0.1) locked += slow(handling.brake * brake);
    else if (throttle === 0) force += (approach(speed, -REVERSE_SPEED, REVERSE_ACCELERATION * brake * dt) - speed) / dt;
  }
  if (handbrake > 0) locked += slow(handling.handbrake * handbrake);
  else force += slow((ROLLING_DRAG + Math.abs(speed) * 0.04) * (1 - Math.max(throttle, brake)));
  return { force, locked };
}

/** Moottori ja etupyörät seuraavat syötteitä omalla viiveellään. */
function updateInputs(car, { throttle, steer }, dt) {
  const { handling, speed, sideSpeed, yawRate } = car;
  car.throttle = approach(car.throttle, throttle, (throttle > car.throttle ? handling.response : THROTTLE_RELEASE) * dt);

  const cornering = Math.atan((WHEELBASE * (handling.frontGrip + handling.rearGrip)) / Math.max(speed ** 2, 1));
  const limit = Math.min(MAX_STEER, cornering + STEER_MARGIN);

  const travel = speed > 1 ? Math.atan2(sideSpeed + AXLE * yawRate, speed) : 0;
  const assist = COUNTER_STEER * smoothstep(speed, 4, 9) * smoothstep(Math.abs(car.rearSlip), 0.06, 0.2);

  const target = clamp(travel * assist + steer * limit, -MAX_STEER, MAX_STEER);
  car.steer += (target - car.steer) * (1 - Math.exp(-WHEEL_RATE * handling.steering * dt));
}

/** Kori heilahtaa jousien varassa kohti uutta kiihtyvyyttä, joten paino siirtyy pienellä viiveellä. */
function updateBody(car, ahead, across, dt) {
  const { suspension, damping } = car.handling;
  const frequency = 2 * Math.PI * suspension;
  const pull = frequency ** 2;
  const resist = 2 * damping * frequency;
  car.pitchRate += (pull * (ahead - car.pitch) - resist * car.pitchRate) * dt;
  car.pitch += car.pitchRate * dt;
  car.rollRate += (pull * (across - car.roll) - resist * car.rollRate) * dt;
  car.roll += car.rollRate * dt;
}

/** Luisukulma, johon auto pyrkii. Vastaohjaus ja kaasun nosto oikaisevat auton sitä enemmän, mitä pidempään ne kestävät. */
function targetDrift({ driftAngle, handling, throttle, speed }, { brake, handbrake, steer }) {
  const side = Math.sign(driftAngle);
  const inward = -side * steer;
  const power = Math.max(throttle, handbrake, DRIFT_BRAKE * brake);
  // Ilman ohjausta kulma hiipuu hitaasti eikä heilahda vastakkaiselle puolelle.
  const hold = Math.min(DRIFT_HOLD, Math.abs(driftAngle) * 0.85);
  if (inward < 0) return side * power * hold * Math.max(1 + 1.5 * inward, 0);
  const deep = handling.angle * (1 + (DRIFT_FAST - 1) * smoothstep(speed, 18, 38));
  const held = hold + (deep - hold) * inward;
  return side * (power * held + (1 - power) * DRIFT_COAST * inward);
}

/** Kulkusuuntaa kääntävä kiihtyvyys (m/s², vasen on positiivinen), kun luisussa ohjataan mutkaan päin. */
function driftPull({ driftAngle, handling, stability }, { steer }, total) {
  const side = -Math.sign(driftAngle);
  const angle = smoothstep(Math.abs(driftAngle), 0.08, 0.5);
  return side * DRIFT_TURN * handling.frontGrip * angle * Math.max(side * steer, 0) * stability * smoothstep(total, 6, 14);
}

function step(car, controls, dt) {
  const { handbrake } = controls;
  updateInputs(car, controls, dt);

  const { handling, speed, sideSpeed, yawRate, steer, throttle } = car;
  const reference = Math.max(Math.abs(speed), 1);
  const direction = speed < 0 ? -1 : 1;
  const frontSlip = Math.atan2(sideSpeed + AXLE * yawRate, reference) - steer * direction;
  const rearSlip = Math.atan2(sideSpeed - AXLE * yawRate, reference);

  const sliding = smoothstep(Math.abs(rearSlip), 0.1, 0.35);
  const spinning = throttle * smoothstep(Math.abs(controls.steer), 0.5, 0.95) * smoothstep(speed, 6, 9);
  car.wheelspin = approach(car.wheelspin, spinning, (spinning > car.wheelspin ? WHEELSPIN_RISE : WHEELSPIN_FALL) * dt);
  const breakaway = handling.breakaway * smoothstep(car.wheelspin, 0.4, 1) * (1 - sliding);
  const bite = (1 - handling.powerSlide * throttle * sliding - breakaway) * (1 - (1 - HANDBRAKE_GRIP) * handbrake);
  car.bite += (bite - car.bite) * (1 - Math.exp(-(bite < car.bite ? GRIP_LOSS_RATE : handling.recovery) * dt));

  const ahead = LOAD_AHEAD * handling.weight * car.pitch;
  const spread = 1 - LOAD_ACROSS * handling.weight * Math.abs(car.roll);
  const frontGrip = handling.frontGrip * (1 - ahead) * spread;
  const rearGrip = handling.rearGrip * (1 + ahead) * spread * car.bite;

  // Hiljaisessa vauhdissa ja peruuttaessa renkaat vain vierivät: silloin käytetään tarkkaa vierintämallia.
  const total = Math.hypot(speed, sideSpeed);
  const dynamic = smoothstep(total, 2, 5) * (speed > 0 ? 1 : smoothstep(Math.abs(sideSpeed), 1.5, 4));

  const front = tyreForce(frontSlip, frontGrip) * dynamic;
  const rear = tyreForce(rearSlip, rearGrip) * dynamic;
  const { force, locked } = longitudinalForce(car, controls, dt);
  // Luisussa jarruttavat renkaat hidastavat kulkusuuntaan. Muuten auto kääntyisi jarrulla poikittain.
  const across = locked * sliding * Math.sin(car.driftAngle);
  const drive = force + locked * (1 - sliding * (1 - Math.cos(car.driftAngle)));

  const scrub = speed > 0 ? handling.slideDrag * speed * Math.abs(Math.sin(car.driftAngle)) : 0;

  const pull = driftPull(car, controls, total) * dynamic;

  let nextSpeed = speed + (drive - scrub - front * Math.sin(steer) - pull * Math.sin(car.driftAngle) + yawRate * sideSpeed) * dt - GRAVITY * car.climb * dt;
  let nextSide = sideSpeed + (front * Math.cos(steer) + rear + across + pull * Math.cos(car.driftAngle) - yawRate * speed) * dt - GRAVITY * car.bank * dt;
  let nextYaw = yawRate + ((AXLE * (front * Math.cos(steer) - rear)) / handling.yawInertia) * dt;

  const pathRate = (front + rear + pull) / Math.max(total, 3);
  const spring = DRIFT_SPRING * handling.settling * (1 + 2 * smoothstep(Math.abs(car.driftAngle), DRIFT_LIMIT - 0.2, DRIFT_LIMIT + 0.2));
  const stabilise = spring * (car.driftAngle - targetDrift(car, controls)) + DRIFT_DAMPING * handling.settling * (pathRate - yawRate);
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

  updateBody(car, drive, front + rear + pull + rollingYaw * nextSpeed * (1 - dynamic), dt);

  const turn = Math.PI * 2;
  const wheelspin = 1 + 0.8 * throttle * sliding;
  car.frontSpin = (car.frontSpin - (nextSpeed / WHEEL_RADIUS) * dt) % turn;
  car.rearRoll = (nextSpeed / WHEEL_RADIUS) * wheelspin * (1 - handbrake);
  car.rearSpin = (car.rearSpin - car.rearRoll * dt) % turn;
}

/** Pyörien paikat maailmassa. */
export function wheelPositions({ x, y, z, heading, climb, bank }) {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  return [[AXLE, -TRACK], [AXLE, TRACK], [-AXLE, -TRACK], [-AXLE, TRACK]].map(([ahead, right]) => ({
    x: x - sin * ahead + cos * right,
    y: y + climb * ahead - bank * right,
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

/**
 * Edistää ajomallia lyhyin askelin, jotta ajotuntuma ei riipu ruudunpäivityksestä.
 * Syötteet ovat portaattomia: throttle, brake ja handbrake 0…1, steer -1…1 (vasen on positiivinen).
 */
export function updateVehicle(car, controls, dt, barriers = null) {
  const steps = Math.ceil(dt / MAX_STEP);
  for (let i = 0; i < steps; i++) {
    step(car, controls, dt / steps);
    car.impact *= Math.exp((-IMPACT_FADE * dt) / steps);
    barriers?.collide(car, dt / steps);
  }
}
