/**
 * Ilmalento ja jousitus kaikille ajoneuvoille, jotka hyppäävät (rides.js). Laskee vain pystysuunnan ja asennon:
 * vaakasuuntaisen liikkeen tekee ajomalli (rideModel.js). Yksiköt: metri, sekunti, radiaani.
 */
export const GRAVITY = 9.81;

const FOLLOW = 0.9; // m/s; näin hitaasti pakenevaa maata jousitus vielä seuraa, joten pikkutöyssy ei irrota kelkkaa
const TILT_RATE = 26; // 1/s; kuinka nopeasti runko asettuu rinteen suuntaan
const ALIGN = 3.4; // 1/s; ilmassa keula kääntyy itsestään kohti lentosuuntaa
const TILT_KEEP = 0.35; // osuus huulella saadusta pyörimisestä, joka jatkuu ilmassa
const LANDING_FADE = 5; // 1/s
const HIT_LOSS = 0.022; // vauhdista katoava osuus jokaista osuman m/s kohti
const SQUAT = [-0.2, 0.13]; // jousituksen liikevara (m)

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/** Ajomallin tilaan lisättävät kentät. air on korkeus maasta (m): nollassa ollaan maassa. */
export const createFlight = () => ({
  air: 0,
  airTime: 0, // s; kuinka kauan tämänhetkinen lento on kestänyt
  rise: 0, // pystynopeus (m/s)
  tilt: 0, // keulan nousukulma
  tiltRate: 0,
  lean: 0, // kallistus vasemmalle
  squat: 0, // jousituksen painuma (m), miinus on kasassa
  squatRate: 0,
  landing: 0, // viimeisimmän alastulon voima (m/s), hiipuu nopeasti
  flights: 0, // valmiit lennot; uusin on kentässä flight
  flight: null, // { time, length, height, clean, rough }
  launch: null,
});

/** Maan korkeus ja kaltevuus ajoneuvon alla. reach on [etu-, takapisteen] etäisyys ja sivupisteen etäisyys. */
function footing({ x, z, heading }, { front, rear, side }, heightAt) {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const nose = heightAt(x - sin * front, z - cos * front);
  const tail = heightAt(x + sin * rear, z + cos * rear);
  const left = heightAt(x - cos * side, z + sin * side);
  const right = heightAt(x + cos * side, z - sin * side);
  return { level: (nose * rear + tail * front) / (front + rear), slope: (nose - tail) / (front + rear), bank: (left - right) / (2 * side) };
}

/**
 * Yksi askel. spec: { front, rear, side, airControl, whip, clean, rough, spring, damping }. clean on kovin osuma (m/s),
 * joka on vielä puhdas alastulo, ja rough se, josta alkaen alastulo on huono. level on keulan ja rinteen
 * suurin ero puhtaassa alastulossa (rad, oletus 0,32) ja airThrottle kaasun osuus keulan
 * nostosta jarruun verrattuna (oletus 0,25). follow on nopeus (m/s), jolla pakenevaa pintaa vielä seurataan. forward on nopeus keulan suuntaan.
 */
export function stepFlight(ride, { brake, throttle, steer }, forward, spec, heightAt, dt) {
  const { level, slope, bank } = footing(ride, spec, heightAt);
  const ground = Math.atan(slope);
  const before = ride.rise;
  const free = ride.rise - GRAVITY * dt;
  const leaving = ride.y + free * dt - level;
  const flying = ride.air > 0 ? leaving > 0 : leaving > (spec.follow ?? FOLLOW) * dt;

  if (flying) {
    if (ride.air === 0) {
      ride.launch = { x: ride.x, z: ride.z, top: 0 };
      ride.airTime = 0;
      ride.tiltRate = clamp(ride.tiltRate * TILT_KEEP, -0.8, 0.8);
    }
    ride.rise = free;
    ride.y += free * dt;
    ride.air = Math.max(ride.y - level, 1e-4);
    ride.airTime += dt;
    ride.launch.top = Math.max(ride.launch.top, ride.air);
    // Jarru painaa keulaa ja kaasu nostaa sitä, kuten oikea telamatto ilmassa.
    const path = Math.atan2(ride.rise, Math.max(Math.abs(forward), 5));
    const wanted = 0.8 * path + spec.airControl * ((spec.airThrottle ?? 0.25) * throttle - brake);
    ride.tiltRate += (ALIGN * (wanted - ride.tilt) - ride.tiltRate) * (1 - Math.exp(-6 * dt));
    ride.tilt += ride.tiltRate * dt;
    ride.lean += (steer * spec.whip - ride.lean) * (1 - Math.exp(-5 * dt));
    ride.squatRate += -ride.squat * 40 * dt; // paino ei enää paina jousia
  } else {
    const landed = ride.air > 0;
    const climbing = landed ? forward * slope : (level - ride.y) / dt;
    if (landed) {
      const hit = Math.max(climbing - free, 0) * Math.cos(ground);
      const miss = Math.abs(ride.tilt - ground);
      const slip = Math.abs(ride.driftAngle);
      const clean = hit < spec.clean && miss < (spec.level ?? 0.32) && slip < 0.5;
      const rough = hit > spec.rough || miss > 0.75;
      ride.flight = {
        time: ride.airTime, length: Math.hypot(ride.x - ride.launch.x, ride.z - ride.launch.z), height: ride.launch.top, clean, rough,
      };
      ride.flights++;
      ride.landing = Math.max(ride.landing, hit);
      const keep = (1 - HIT_LOSS * Math.max(hit - 3, 0)) * (rough ? 0.8 : 1);
      ride.speed *= keep;
      ride.sideSpeed *= keep;
      ride.squatRate -= 0.24 * hit;
      ride.air = ride.airTime = 0;
      ride.launch = null;
    } else ride.squatRate -= clamp(0.16 * (climbing - before), -0.12, 0.12);
    ride.rise = climbing;
    ride.y = level;
    const tilt = ride.tilt;
    ride.tilt += (ground - ride.tilt) * (1 - Math.exp(-(landed ? 60 : TILT_RATE) * dt));
    ride.tiltRate = (ride.tilt - tilt) / dt;
    ride.lean += (Math.atan(bank) - ride.lean) * (1 - Math.exp(-14 * dt));
  }

  const pull = (2 * Math.PI * spec.spring) ** 2;
  ride.squatRate += (-pull * ride.squat - 4 * Math.PI * spec.spring * spec.damping * ride.squatRate) * dt;
  ride.squat += ride.squatRate * dt;
  if (ride.squat < SQUAT[0] || ride.squat > SQUAT[1]) {
    ride.squat = clamp(ride.squat, ...SQUAT);
    ride.squatRate *= -0.2;
  }
  ride.landing *= Math.exp(-LANDING_FADE * dt);
  ride.climb = Math.tan(ride.tilt);
  ride.bank = Math.tan(ride.lean);
}
