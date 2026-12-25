import { createRideGround } from './rideGround.js';
import { FOOT, SURF_LANE } from './surfShape.js';
import { createWave, smooth } from './surfWave.js';

const LEAD = { rate: 0.75, most: [3.5, 7], least: -8 }; // kuinka nopeasti murtumiskohta hakeutuu paikalleen (1/s) ja nopeuseron rajat (m/s): seinämällä ja putkessa
const RESCUE = 17; // m/s; kaatumisen jälkeen seuraava seinämä avautuu lautailijan taakse

const mix = (a, b, part) => a + (b - a) * part;

/** Huulen sisäpinnan korkeus kohdassa w: ääretön, jos huulta ei ole yläpuolella. */
function roofAt({ curl, tip, middle, deep, high, dip }, w) {
  const part = (w - middle) / (deep * 1.2);
  if (curl < 0.05 || part < Math.max(Math.cos(tip), -1) || part > 1) return Infinity;
  return high - dip + high * Math.sqrt(Math.max(1 - part * part, 0));
}

/**
 * Vesi ajomallille ja kameralle: sama rajapinta kuin muiden ajoneuvojen maalla (rideGround.js), mutta pinta liikkuu.
 * Murtumiskohta seuraa surffaajaa osuuden omaa vauhtia. Ajoneuvon kenttä gap kertoo, kuinka kaukana se on takana (m),
 * ja koska gap tallennetaan, uusinta näyttää täsmälleen saman aallon.
 */
export function createSurfGround(track) {
  const wave = createWave(track.length);
  const column = {};
  let front = null;
  const columnAt = (along) => wave.columnAt(along, front ?? along - 8, column);
  const ground = createRideGround(track, {
    heightAt: (x, z, y, base, u, { along }) => wave.surface(columnAt(along), u + FOOT),
    surfaceAt: (x, z, u, index) => ({ powder: wave.foamAt(columnAt((index * track.length) / track.samples.length), u + FOOT), ice: 0 }),
    softAt: (side, along) => (side < 0 ? SURF_LANE.low : columnAt(along).wide - FOOT + 0.2),
    hard: SURF_LANE.hard,
    guide: 2.2,
    glance: 0.4,
    gains: true,
  });
  const { collide, follow, reset } = ground;

  /** Murtumiskohta ajoneuvon tilasta. */
  function sync(vehicle) {
    if (vehicle.gap !== undefined) front = ground.placeAt(vehicle).along - vehicle.gap;
  }

  return Object.assign(ground, {
    wave,
    /** Murtumiskohta radalla (m) tai null ennen ensimmäistä ajoneuvoa. */
    breaksAt: () => front,
    reset() {
      reset();
      front = null;
    },
    follow(vehicle) {
      follow(vehicle);
      sync(vehicle);
    },
    /** Onko kohta kuohun tai kaatuvan huulen sisällä (replayDirector.js). */
    isWet(x, y, z) {
      follow({ x, z });
      const { along, u } = ground.placeAt({ x, z });
      const now = columnAt(along);
      const w = u + FOOT;
      if (now.foam > 0.35 && w > -3.5) return true;
      return now.curl > 0.2 && y > roofAt(now, w) - 0.3;
    },
    /**
     * Ajokameran paikka aallon alla: kamera pysyy seinämän ja huulen välissä eikä mene harjan taakse. Muuttaa kohtaa place.
     */
    film(place) {
      const { along, u, index } = ground.placeAt(place);
      const now = columnAt(along);
      const w = u + FOOT;
      const most = mix(0.72 * now.wide, now.middle + 0.12 * now.deep, now.curl);
      const kept = Math.min(w, most);
      const { right } = track.samples[index];
      place.x += right.x * (kept - w);
      place.z += right.z * (kept - w);
      const level = wave.surface(now, kept) + mix(0.55, 1.5, now.foam);
      place.y = Math.max(place.y - (w - kept) * 0.6, level);
      if (now.curl > 0.05) place.y = Math.min(place.y, mix(place.y, Math.max(roofAt(now, kept) - 0.5, level), smooth(now.curl, 0.05, 0.6)));
    },
    /** Ajokamera katsoo enemmän aallon suuntaan kuin laudan keulan suuntaan, joten jyrkkä leikkaus ei heiluta kuvaa. */
    gaze(heading, vehicle) {
      const { tangent } = ground.wayAt(vehicle);
      const off = Math.atan2(-tangent.x, -tangent.z) - heading;
      return heading + 0.62 * Math.atan2(Math.sin(off), Math.cos(off));
    },
    /** Veden korkeus ajoneuvon kohdalla, myös ennen ensimmäistä askelta. */
    levelOf(vehicle) {
      ground.follow(vehicle);
      return ground.heightAt(vehicle.x, vehicle.z);
    },
    /** Radan suunta ja oikea sivu ajoneuvon kohdalla. */
    wayAt: (vehicle) => track.samples[ground.placeAt(vehicle).index],
    /** Aallon poikkileikkaus ajoneuvon kohdalla. */
    columnOf(vehicle) {
      const { along, u } = ground.placeAt(vehicle);
      if (front === null) sync(vehicle);
      return { column: wave.columnAt(along, front ?? along - 8), along, w: u + FOOT };
    },
    collide(ride, dt) {
      if (front === null) follow(ride);
      if (front === null) sync(ride);
      const { along } = ground.placeAt(ride);
      const { lead } = ride.handling;
      const speed = Math.hypot(ride.speed, ride.sideSpeed);
      const tube = wave.tubeLengthAt(front + 6);
      const hollow = smooth(tube, 6, 12);
      const wanted = lead.wall + (lead.tube - lead.wall) * hollow;
      const ahead = wave.between(along - front);
      let pace = wave.paceAt(front) + Math.min(Math.max((ahead - wanted) * LEAD.rate * (ahead < wanted ? 1.6 : 1), LEAD.least), LEAD.most[0] + (LEAD.most[1] - LEAD.most[0]) * hollow);
      if (ahead > 24) pace = Math.max(pace, speed); // aalto ei jää surffaajasta
      if (ahead < -tube - 2) pace = Math.min(pace, speed * 0.85); // eikä surffaaja aallosta
      if (ride.fall > 0) pace = ahead < lead.wall ? speed - RESCUE : speed;
      front += pace * dt;
      ride.gap = ahead - pace * dt;
      const before = ground.placeAt(ride).along;
      collide.call(ground, ride, dt);
      ride.gap += wave.between(ground.placeAt(ride).along - before);
      ride.tube = wave.tubeAt(columnAt(along), ground.placeAt(ride).u + FOOT, ride.y);
    },
  });
}
