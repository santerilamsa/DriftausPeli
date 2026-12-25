import * as THREE from 'three';
import { detailShare } from './detail.js';
import { createSnowSpray } from './snowSpray.js';
import { createSurfSpray } from './surfSpray.js';
import { smooth } from './surfWave.js';
import { velocityOf } from './vehicle.js';

const { clamp } = THREE.MathUtils;
const RATES = { splash: 60, curtain: 34, crest: 26, roll: 24 }; // hiukkasia sekunnissa
const spread = (amount) => (Math.random() - 0.5) * 2 * amount;

/**
 * Laudan ja aallon pärskeet: reunasta lentävä vesiviuhka, vana seinämässä (surfSea.js piirtää sen veteen), huulen iskukohdan
 * roiske, harjalta tuulessa lentävä pisara ja kuohun päällä leijuva sumu.
 */
export function createSurfWake(headlights) {
  const object = new THREE.Group();
  const [spray, mist] = [createSnowSpray(headlights), createSnowSpray(headlights)];
  const drops = createSurfSpray();
  object.add(spray.object, mist.object, drops.object);
  let water = null;
  let last = null; // edellinen kohta radalla
  let flights = null;
  let fallen = false;
  let tone = [1, 1, 1];
  const pending = { rail: 0, tail: 0, haze: 0, fall: 0, splash: 0, curtain: 0, crest: 0, roll: 0 };
  const column = {};
  const [spot, lip] = [new THREE.Vector3(), [0, 0]];

  /** Aallon omat pärskeet: along on kohta radalla. */
  function breaking(dt, share, front, right, ahead, inside) {
    const { wave, sea } = water;
    const each = (name, rate, work) => {
      pending[name] += rate * share * dt;
      for (; pending[name] >= 1; pending[name]--) work();
    };
    const drop = (e, w, y, outward, up, forward, strength, size, life, solid = false) => {
      sea.pointAt(front - e, w, y, spot);
      mist.spawn(spot.x, spot.y, spot.z, {
        x: right.x * outward + ahead.x * forward + spread(0.6), y: up, z: right.z * outward + ahead.z * forward + spread(0.6),
      }, strength, solid, { size, life, tone });
    };
    const tube = wave.tubeLengthAt(front);
    // Huuli iskee veteen ja heittää roiskeen ylös.
    each('splash', RATES.splash * (1 - 0.9 * inside), () => {
      const e = 3.4 + Math.random() ** 1.4 * (tube + 5);
      wave.columnAt(front - e, front, column);
      if (column.curl < 0.2 && column.foam < 0.2) return;
      wave.lip(column, 1, lip);
      const force = column.crest / 4.5;
      const solid = Math.random() < 0.45;
      drop(e, lip[0] - 0.3 + spread(0.7), Math.max(Math.min(lip[1], 0.5), 0.05), -1.5 - 2.5 * Math.random(), (1.6 + 4.2 * Math.random()) * force, 1 + spread(1.5), 0.62, (0.9 + 0.8 * Math.random()) * force, 0.8, solid);
    });
    // Pisarat irtoavat putoavasta huulesta.
    each('curtain', RATES.curtain, () => {
      const e = -2 + Math.random() * (tube + 3);
      wave.columnAt(front - e, front, column);
      if (column.curl < 0.15) return;
      wave.lip(column, 1, lip);
      drop(e, lip[0], lip[1], -2.2, -0.5, 1.5, 0.35, 0.5, 0.5, Math.random() < 0.6);
    });
    // Maatuuli puhaltaa harjalta pisaraa ulapalle.
    each('crest', RATES.crest, () => {
      const e = -16 + Math.random() * 19;
      wave.columnAt(front - e, front, column);
      if (column.crest < 2.4) return;
      wave.lip(column, 1.3 + 0.5 * Math.random(), lip);
      drop(e, lip[0], lip[1] + 0.05, 3.5 + 2.5 * Math.random(), 1.6 + 1.6 * Math.random(), 0.5, 0.30 * smooth(e, -18, -2), 0.95, 0.9);
    });
    // Kuohun päällä leijuva sumu
    each('roll', RATES.roll, () => {
      const e = tube + 3 + Math.random() ** 1.5 * 34;
      wave.columnAt(front - e, front, column);
      if (column.foam < 0.3) return;
      const w = -1 + Math.random() * 7;
      drop(e, w, wave.surface(column, w) + 0.1, -0.8, 1.3 + 2 * Math.random(), 0.8, 0.40, 1.5, 1.1, Math.random() < 0.25);
    });
  }

  return {
    object,
    begin(world, theme) {
      water = world.surf;
      const light = theme.sun ? theme : { ...theme, moonlight: theme.moonlight * 1.4 };
      spray.setTheme(light);
      mist.setTheme(light);
      drops.setTone(new THREE.Color(theme.sea.foam).multiplyScalar(theme.sun ? 1.35 : 0.42));
      tone = theme.sun ? [1.0, 1.02, 1.03] : [0.80, 0.95, 1.1];
    },
    clear() {
      spray.clear();
      drops.clear();
      mist.clear();
      water?.sea.clear();
      last = flights = null;
      fallen = false;
      for (const name in pending) pending[name] = 0;
    },
    update(surf, dt, { camera, shade }) {
      if (!water || dt <= 0) {
        spray.update(0, camera, { shade });
        mist.update(0, camera, { shade });
        return;
      }
      const share = Math.min(detailShare(), 1);
      const { ground, wave, sea } = water;
      const { column: here, along, w } = ground.columnOf(surf);
      const { right, tangent } = ground.wayAt(surf);
      const speed = Math.hypot(surf.speed, surf.sideSpeed);
      const flying = surf.air > 0.02;
      const velocity = velocityOf(surf);
      const [sin, cos] = [Math.sin(surf.heading), Math.cos(surf.heading)];
      const slope = -surf.bank; // nousu oikealle
      const force = clamp((Math.abs(surf.roll) - 2.5) / 9 + Math.abs(Math.sin(surf.driftAngle)) * 1.1, 0, 1.5);
      const rush = clamp((speed - 5) / 9, 0, 1.2);

      // Vana seinämässä: jokainen kuljettu radan pätkä merkitään kerran.
      const steps = last === null ? 0 : wave.between(along - last);
      if (steps > 0 && steps < 8) {
        for (let at = last; wave.between(along - at) > 0; at = wave.wrap(at + 0.8)) {
          if (surf.fall > 0) sea.mark(at, w, 0.95, 1.7); // kaatumisesta jää vaahtoa
          else sea.mark(at, w, flying ? 0 : clamp(0.5 + 0.35 * force, 0, 0.85), 0.5 + 0.22 * force);
        }
      }
      if (steps > 0 || last === null || steps < -3) last = along;

      const throwing = flying || surf.fall > 0 ? 0 : force * rush;
      const outer = Math.sign(surf.driftAngle || surf.roll) * (Math.abs(surf.driftAngle) > 0.08 ? -1 : 1); // vesi lentää kaarteesta ulospäin
      const emit = (side, back, out, up, carried, strength, size, solid) => {
        const t = Math.random();
        spray.spawn(
          surf.x + cos * side + sin * back - velocity.x * dt * t, surf.y + slope * side - surf.climb * back + 0.04, surf.z - sin * side + cos * back - velocity.z * dt * t,
          { x: velocity.x * carried + cos * out + spread(0.4), y: up + slope * out * 0.6 + (surf.rise ?? 0) * carried, z: velocity.z * carried - sin * out + spread(0.4) }, strength, solid, { tone, size, life: 0.85 },
        );
      };
      // Reunan viuhka: ohutta vesikalvoa ja pisaroita, jotka lähtevät reunan koko pituudelta ulos ja ylös.
      pending.rail += 1300 * throwing * share * dt;
      for (; pending.rail >= 1; pending.rail--) {
        const [back, t, sheet] = [0.1 + 0.75 * Math.random(), Math.random(), Math.random() < 0.34];
        const side = outer * 0.2;
        const fan = (0.25 + 0.75 * Math.random() ** 0.7) * (0.55 + 0.6 * back);
        const [out, up] = [outer * (1.2 + 4.2 * throwing) * fan, (1.0 + 4.0 * throwing) * fan];
        drops.spawn(
          surf.x + cos * side + sin * back - velocity.x * dt * t, surf.y + slope * side - surf.climb * back + 0.02, surf.z - sin * side + cos * back - velocity.z * dt * t,
          velocity.x * 0.5 + cos * out + spread(0.35), up + slope * out * 0.6 + spread(0.3), velocity.z * 0.5 - sin * out + spread(0.35),
          sheet ? 0.07 + 0.10 * Math.random() : 0.008 + 0.024 * Math.random() ** 2, sheet ? 0.36 : 0.8, sheet,
        );
      }
      pending.haze += 14 * throwing * share * dt;
      for (; pending.haze >= 1; pending.haze--) emit(outer * 0.4, 0.8, outer * 2.4 * throwing, 1.6 * throwing, 0.3, 0.16, 0.5, false);
      // Pyrstöstä ja reunasta irtoaa aina hieman vettä.
      pending.tail += (flying || surf.fall > 0 ? 0 : 26 * rush) * share * dt;
      for (; pending.tail >= 1; pending.tail--) emit(0.16 + spread(0.08), 0.5 + 0.4 * Math.random(), 0.5 + 0.9 * Math.random(), 0.5 + 0.9 * Math.random(), 0.25, 0.25, 0.35, Math.random() < 0.7);
      const burst = (count, power) => {
        for (let i = 0; i < count * share; i++) {
          const angle = Math.random() * 6.28;
          const [far, up] = [(1 + 3.5 * Math.random()) * power, (1.5 + 5 * Math.random()) * power];
          for (const sheet of [false, false, true]) drops.spawn(surf.x + Math.cos(angle) * 0.4, surf.y + 0.05, surf.z + Math.sin(angle) * 0.4, velocity.x * 0.45 + Math.cos(angle) * far + spread(0.5), up + spread(0.8), velocity.z * 0.45 + Math.sin(angle) * far + spread(0.5), sheet ? 0.16 : 0.012 + 0.03 * Math.random() ** 2, sheet ? 0.4 : 0.85, sheet);
          emit(Math.cos(angle) * 0.4, Math.sin(angle) * 0.8, Math.cos(angle) * 3 * power * Math.random(), (1 + 4 * Math.random()) * power, 0.45, 0.6, 0.9, i % 2 === 0);
        }
      };
      if (flights !== null && surf.flights > flights) burst(40, clamp((surf.landing ?? 0) / 8, 0.35, 1));
      flights = surf.flights;
      if (surf.fall > 0.6 && !fallen) burst(80, 1.1);
      if (surf.fall > 0.15) {
        pending.fall += 260 * share * dt;
        for (; pending.fall >= 1; pending.fall--) burst(1, 0.7);
      }
      fallen = surf.fall > 0;

      if (ground.breaksAt() !== null) breaking(dt, share, ground.breaksAt(), right, tangent, surf.tube ?? 0);
      if (here.foam > 0.4 && Math.random() < 20 * dt * share) emit(spread(0.6), spread(0.8), spread(1), 1.5, 0.5, 0.5, 1, false);
      spray.update(dt, camera, { shade });
      drops.update(dt);
      mist.update(dt, camera, { shade });
    },
  };
}
