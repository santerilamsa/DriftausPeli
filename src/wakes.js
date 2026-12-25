import * as THREE from 'three';
import { detailShare } from './detail.js';
import { createDirtWake } from './dirtWake.js';
import { createSnowSpray } from './snowSpray.js';
import { createSnowTracks } from './snowTracks.js';
import { createSurfWake } from './surfWake.js';
import { velocityOf } from './vehicle.js';

/**
 * Ajoneuvon jättämät jäljet ja hiukkaset id:n mukaan. Autoilla ne ovat renkaanjäljet, savu ja kivet (main.js), ja
 * jokaisella muulla ajoneuvolla (rides.js) oma tekijänsä:
 *   object                        näytettävä ryhmä
 *   begin(world, theme, prepare)  kenttä vaihtui: valo ja pinnat; prepare lisää yövalot materiaaleihin
 *   clear()                       ajo alkaa alusta
 *   update(vehicle, dt, { camera, ground, shade, tail })
 */
const { clamp } = THREE.MathUtils;
const SKI = { x: 0.52, front: 1.0, half: 0.15 };
const BELT = { front: 0.1, rear: 1.15, half: 0.36 };

function createSnowWake(headlights) {
  const object = new THREE.Group();
  const [tracks, spray] = [createSnowTracks(), createSnowSpray(headlights)];
  object.add(tracks.object, spray.object);
  let flights = null;
  const pending = { belt: 0, ski: 0, clump: 0 };
  const [forward, sideways, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const spread = (amount) => (Math.random() - 0.5) * 2 * amount;

  return {
    object,
    begin(world, theme, prepare) {
      tracks.setSnow(world.snow, theme.ground.color);
      spray.setTheme(theme);
      if (!world.day) prepare(tracks.object);
    },
    clear() {
      tracks.clear();
      spray.clear();
      flights = null;
      pending.belt = pending.ski = pending.clump = 0;
    },
    update(ride, dt, { camera, ground, shade, tail }) {
      const { heading, climb = 0, bank = 0, powder = 0, ice = 0 } = ride;
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      const flying = ride.air > 0.02;
      const speed = Math.hypot(ride.speed, ride.sideSpeed);
      const at = (right, ahead) => ({ x: ride.x + cos * right - sin * ahead, z: ride.z - sin * right - cos * ahead });
      const slide = Math.abs(Math.sin(ride.driftAngle));
      const soft = 1 - 0.85 * ice;

      forward.set(-sin, climb, -cos);
      sideways.set(cos, -bank, -sin);
      up.crossVectors(sideways, forward).normalize();
      const deep = clamp(0.16 + powder * 0.85 + slide * 0.5 + ride.wheelspin * 0.2, 0, 1) * soft;
      const alpha = flying ? 0 : 0.35 + 0.6 * soft;
      tracks.add([
        { ...at(-SKI.x, SKI.front), half: SKI.half + 0.12 * ride.frontSlide + 0.05 * powder, alpha, ski: true, deep: deep * 0.8 },
        { ...at(SKI.x, SKI.front), half: SKI.half + 0.12 * ride.frontSlide + 0.05 * powder, alpha, ski: true, deep: deep * 0.8 },
        { ...at(0, -BELT.rear), half: BELT.half + 0.5 * slide + 0.06 * powder, alpha, ski: false, deep },
      ], ground.heightAt, [up.x, up.y, up.z]);

      if (dt > 0) {
        const share = Math.min(detailShare(), 1);
        const velocity = velocityOf(ride);
        const rush = clamp((speed - 2) / 16, 0, 1);
        const throwing = clamp(0.34 * rush + 0.75 * powder * rush + 0.9 * ride.wheelspin * clamp(speed / 5, 0.3, 1) + 1.1 * ride.rearSlide * rush, 0, 1.6) * (flying ? 0 : 1) * (1 - 0.6 * ice);
        const outward = Math.sign(ride.driftAngle) * -1; // perä liukuu tähän suuntaan, ja lumi lentää sen edellä
        const push = (right, ahead, height, side, lift, back, strength, clump) => {
          const t = Math.random();
          const spot = at(right, ahead);
          const carried = clump ? 0.75 : 0.42;
          spray.spawn(spot.x - velocity.x * dt * t + spread(0.08), ride.y + climb * ahead - bank * right + height, spot.z - velocity.z * dt * t + spread(0.08), {
            x: velocity.x * carried + cos * side + sin * back + spread(0.5),
            y: ride.rise * carried + lift,
            z: velocity.z * carried - sin * side + cos * back + spread(0.5),
          }, strength, clump);
        };
        pending.belt += 58 * throwing * share * dt;
        for (; pending.belt >= 1; pending.belt--) {
          push(spread(0.2), -BELT.rear - 0.1, 0.12, outward * slide * speed * 0.42 * Math.random() + spread(0.6), 0.8 + 2.3 * throwing * Math.random(), 1.5 * ride.wheelspin, clamp(0.25 + 0.5 * throwing, 0, 0.95), false);
        }
        pending.clump += 85 * throwing * throwing * share * dt;
        for (; pending.clump >= 1; pending.clump--) {
          push(spread(0.22), -BELT.rear, 0.1, outward * slide * speed * 0.5 * Math.random() + spread(1.2), 1.4 + 4 * Math.random() * (0.4 + throwing), 5 * ride.wheelspin * Math.random(), 1, true);
        }
        // Sukset kyntävät: kaarteessa ulompi suksi heittää lumen ulospäin, irtolumessa kumpikin.
        const plough = clamp(ride.frontSlide * 1.1 + powder * 0.8, 0, 1.4) * rush * (flying ? 0 : 1) * (1 - 0.5 * ice);
        pending.ski += 46 * plough * share * dt;
        for (; pending.ski >= 1; pending.ski--) {
          const lead = Math.sign(ride.roll) || 1; // plus kaartaa vasemmalle, jolloin oikea suksi painaa
          const side = Math.random() < 0.5 + 0.4 * lead * (1 - powder) ? 1 : -1;
          push(side * SKI.x, SKI.front + 0.2, 0.06, side * (1.2 + 2.4 * Math.random()), 0.7 + 1.9 * Math.random() * plough, 0, 0.2 + 0.4 * plough, Math.random() < 0.3);
        }
        if (flights !== null && ride.flights > flights) {
          // Alastulo pöllyttää lumen joka suuntaan.
          const force = clamp((ride.landing ?? 0) / 9, 0.2, 1);
          for (let i = 0; i < 46 * force * share; i++) push(spread(0.7), spread(1.3), 0.05, spread(3.2), 0.6 + 2.6 * Math.random() * force, spread(1.5), 0.35 + 0.5 * force, i % 3 === 0);
        }
        flights = ride.flights;
      }
      spray.update(dt, camera, { shade, tail });
    },
  };
}

const WAKES = { kelkka: createSnowWake, motocross: createDirtWake, surffi: createSurfWake };
/** Ajoneuvon jäljet tai null, jos ajoneuvo on auto. */
export const createWake = (id, headlights) => WAKES[id]?.(headlights) ?? null;
