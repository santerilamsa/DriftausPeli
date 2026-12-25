import * as THREE from 'three';
import { detailShare } from './detail.js';
import { createSnowSpray } from './snowSpray.js';
import { createTrackRibbon } from './trackRibbon.js';
import { velocityOf } from './vehicle.js';

/** Motocrosspyörän jäljet: nappularenkaiden painaumat, takarenkaan heittämät paakut ja hiekka sekä pöly. */
const { clamp } = THREE.MathUtils;
const AXLE = 0.74; // akselien etäisyys keskeltä (m)
const TYRE = { front: 0.056, rear: 0.080 }; // nauhan puolikas leveys (m)
const NEARBY = 45; // m; näin lähellä myös vastustajan pyörä pöllyttää
const NIGHT = [6.4, 5.4, 4.2]; // mastojen lämmin valo, jota hiukkasten varjostin ei laske

export function createDirtWake(headlights) {
  const object = new THREE.Group();
  const spray = createSnowSpray(headlights);
  object.add(spray.object);
  const ribbons = new WeakMap(); // kentän rakentaja tekee maan materiaalin, joten nauha vaihtuu sen mukana
  let tracks = null;
  let tones = null;
  let states = new WeakMap(); // ajoneuvo → kertyvät hiukkaset ja lentojen määrä
  const [forward, sideways, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const spread = (amount) => (Math.random() - 0.5) * 2 * amount;
  const stateOf = (ride) => {
    if (!states.has(ride)) states.set(ride, { clod: 0, dust: 0, front: 0, flights: null });
    return states.get(ride);
  };

  /** Hiukkaset yhdestä pyörästä. share on niiden määrä verrattuna pelaajan pyörään parhaalla tarkkuudella. */
  function emit(ride, dt, share) {
    const { heading, climb = 0, bank = 0, powder = 0, ice = 0, wheelie = 0 } = ride;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const speed = Math.hypot(ride.speed, ride.sideSpeed);
    const at = (right, ahead) => ({ x: ride.x + cos * right - sin * ahead, z: ride.z - sin * right - cos * ahead });
    const slide = Math.abs(Math.sin(ride.driftAngle));
    const wet = clamp(ice / 0.4, 0, 1);
    const pending = stateOf(ride);
    const velocity = velocityOf(ride);
    const flying = ride.air > 0.02;
    const rolling = flying ? 0 : 1;
    const drive = clamp(0.52 * ride.throttle + 0.95 * ride.wheelspin + 0.9 * ride.rearSlide, 0, 1.6) * clamp(speed / 4, 0.25, 1) * rolling;
    const outward = Math.sign(ride.driftAngle) * -1;
    const pick = () => (Math.random() < powder ? tones.sand : Math.random() < 0.25 + 0.75 * wet ? tones.wet : Math.random() < 0.6 ? tones.clay : tones.dry);
    const push = (right, ahead, height, { side = 0, lift = 0, back = 0, carried, strength, clump = false, look }) => {
      const t = Math.random();
      const spot = at(right, ahead);
      spray.spawn(spot.x - velocity.x * dt * t + spread(0.04), ride.y + climb * ahead - bank * right + height, spot.z - velocity.z * dt * t + spread(0.04), {
        x: velocity.x * carried + cos * side + sin * back + spread(0.4),
        y: ride.rise * carried + lift,
        z: velocity.z * carried - sin * side + cos * back + spread(0.4),
      }, strength, clump, look);
    };
    // Rengas heittää maan taakse ja ylös kaaressa: paakut lentävät pitkälle, hienoin aines jää pölynä ilmaan.
    const clods = clamp(drive * (0.75 + 1.1 * powder), 0, 2);
    pending.clod += 210 * clods * share * dt;
    for (; pending.clod >= 1; pending.clod--) {
      const force = 0.35 + 0.65 * Math.random();
      push(spread(0.05), -AXLE - 0.16, 0.10, {
        side: outward * slide * speed * 0.55 * Math.random() + spread(0.9), lift: (1.6 + 4.6 * force) * (0.55 + 0.45 * Math.min(clods, 1)), back: (2 + 6.5 * force) * Math.min(clods, 1.2),
        carried: 0.55, strength: 1, clump: true, look: { tone: pick(), size: 1.25 + 1.1 * Math.random(), life: 1.3 },
      });
    }
    const dusty = (1 - 0.8 * wet) * (clamp((speed - 3) / 14, 0, 1) * 0.42 + 0.75 * drive + 0.5 * powder * clamp(speed / 10, 0, 1)) * rolling;
    pending.dust += 40 * dusty * share * dt;
    for (; pending.dust >= 1; pending.dust--) {
      push(spread(0.1), -AXLE - 0.2, 0.08, {
        side: outward * slide * speed * 0.3 * Math.random() + spread(0.4), lift: 0.5 + 1.3 * Math.random() * (0.4 + drive), back: 1.6 * drive,
        carried: 0.30, strength: clamp(0.13 + 0.26 * dusty, 0, 0.5) * (1 - 0.5 * wet), look: { tone: powder > 0.5 ? tones.sand : tones.dust, size: 1.0 + 0.35 * powder, life: 1.5 },
      });
    }
    // Etupyörä halkoo hiekkaa ja roiskuttaa märkää savea kaarteissa.
    const plough = (powder * 0.9 + ride.frontSlide * 0.8 + 0.25 * wet) * clamp((speed - 3) / 12, 0, 1) * rolling * (wheelie > 0.05 ? 0 : 1);
    pending.front += 44 * plough * share * dt;
    for (; pending.front >= 1; pending.front--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      push(side * 0.05, AXLE + 0.1, 0.05, { side: side * (0.8 + 2.2 * Math.random()), lift: 0.8 + 1.9 * Math.random(), carried: 0.7, strength: 1, clump: true, look: { tone: pick(), size: 0.6 } });
    }
    if (pending.flights !== null && ride.flights > pending.flights) {
      const force = clamp((ride.landing ?? 0) / 9, 0.25, 1);
      for (let i = 0; i < 44 * force * share; i++) {
        const clump = i % 3 > 0;
        push(spread(0.12), (i % 2 ? 1 : -1) * AXLE + spread(0.2), 0.05, {
          side: spread(clump ? 3.4 : 2.2), lift: 0.5 + (clump ? 3.2 : 1.1) * Math.random() * force, back: spread(1.2), carried: clump ? 0.6 : 0.35,
          strength: clump ? 1 : 0.22 + 0.3 * force * (1 - 0.6 * wet), clump, look: { tone: clump ? pick() : tones.dust, size: clump ? 0.9 : 1.25, life: clump ? 1 : 1.5 },
        });
      }
    }
    pending.flights = ride.flights;
  }

  return {
    object,
    begin(world, theme, prepare) {
      const { track } = world.earth;
      if (!ribbons.has(track)) ribbons.set(track, createTrackRibbon(track, { most: 9000, step: 0.36, lift: 0.012, ridge: (a) => (Math.abs(a) > 0.5 && Math.abs(a) < 1 ? 0.014 : 0) }));
      if (tracks) object.remove(tracks.object);
      tracks = ribbons.get(track);
      object.add(tracks.object);
      spray.setTheme(theme);
      if (!world.day) prepare(tracks.object);
      tones = Object.fromEntries(['wet', 'clay', 'dry', 'sand', 'dust'].map((name) => [name, new THREE.Color(theme.earth[name]).toArray().map((value, i) => value * (world.day ? 1 : NIGHT[i]))]));
    },
    clear() {
      tracks?.clear();
      spray.clear();
      states = new WeakMap();
    },
    update(ride, dt, { camera, ground, shade, others = [] }) {
      const { heading, climb = 0, bank = 0, powder = 0, ice = 0, wheelie = 0 } = ride;
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      const flying = ride.air > 0.02;
      const speed = Math.hypot(ride.speed, ride.sideSpeed);
      const at = (right, ahead) => ({ x: ride.x + cos * right - sin * ahead, z: ride.z - sin * right - cos * ahead });
      const slide = Math.abs(Math.sin(ride.driftAngle));
      const wet = clamp(ice / 0.4, 0, 1);

      forward.set(-sin, climb, -cos);
      sideways.set(cos, -bank, -sin);
      up.crossVectors(sideways, forward).normalize();
      const smear = clamp(slide * 1.6 + 0.5 * ride.wheelspin * (speed < 6 ? 1 : 0.4), 0, 1);
      tracks.add([
        { ...at(0, AXLE), half: TYRE.front * (1 + 0.6 * powder), alpha: flying || wheelie > 0.05 ? 0 : 0.8, press: [powder || -wet, 0.8 * slide] },
        { ...at(0, -AXLE), half: TYRE.rear * (1 + 0.7 * powder) + 0.10 * slide, alpha: flying ? 0 : 0.88, press: [powder || -wet, smear] },
      ], (x, z) => ground.heightAt(x, z) + ground.rutAt(x, z), [up.x, up.y, up.z]);

      if (dt > 0) {
        const share = Math.min(detailShare(), 1);
        emit(ride, dt, share);
        for (const other of others) if (Math.hypot(other.x - camera.position.x, other.z - camera.position.z) < NEARBY) emit(other, dt, share * 0.4);
      }
      spray.update(dt, camera, { shade });
    },
  };
}
