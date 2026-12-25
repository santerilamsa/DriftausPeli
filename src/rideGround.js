import { nearestSample } from './barriers.js';
import { stationAt } from './elevation.js';
import { velocityOf } from './vehicle.js';

const LOST = 9; // m; näin kaukana viime kohdasta paikka haetaan koko radalta: lähihaku ei yllä pidemmälle
const PUSH = 5.5; // irtolumen työntö takaisin uralle syvyyden metriä kohti (1/s²)
const SINK = 0.75; // sen jarrutus ulospäin (1/s metriä kohti)

/**
 * Maa ajoneuvoille, jotka hyppäävät: korkeus myös uran sivuilla, pinnan laatu ja pehmeä reuna. Sama rajapinta kuin
 * autojen reunoilla (barriers.js), joten kamera ja uusinta eivät tiedä eroa.
 *
 * shape: { heightAt(x, z, y, base, u, spot), surfaceAt(x, z, u, index, sample) → { powder, ice }, soft, hard }. y ja base
 * ovat radan korkeus hyppyrin kanssa ja ilman, ja u on matka keskilinjasta (m, oikea on positiivinen). spot on kohta
 * radalla: { along (m lähdöstä), berm (vallin korkeus, plus on oikealla) }. rutAt(u, spot, sample) on urien syvyys (m),
 * jos pinta on uurteinen: ajomalli kulkee urien yli, mutta pyörät näkyvät niiden pohjalla. guide on, kuinka nopeasti reuna
 * kääntää keulan takaisin radan suuntaan (rad/s metriä kohti), ja glance osuus törmäysvauhdista, joka jatkuu reunaa pitkin.
 * Vauhti ei silti kasva osumassa, paitsi jos gains on tosi: aalto saa vauhdittaa lautaa, jolla on oma ylärajansa (surfModel.js).
 */
export function createRideGround({ samples, room, length }, shape) {
  const count = samples.length;
  const spacing = length / count;
  const { guide = 0.9, glance = 0, gains = false } = shape;
  let current = null;

  function find(x, z) {
    const { index, part } = stationAt(samples, x, z, nearestSample(samples, x, z, current ?? 0, current === null ? count : 10));
    const [a, b] = [samples[index], samples[(index + 1) % count]];
    const mix = (from, to) => from + (to - from) * part;
    const u = (x - mix(a.position.x, b.position.x)) * mix(a.right.x, b.right.x) + (z - mix(a.position.z, b.position.z)) * mix(a.right.z, b.right.z);
    return { index, u, y: mix(a.position.y, b.position.y), base: mix(a.base ?? a.position.y, b.base ?? b.position.y), along: (index + part) * spacing, berm: mix(a.berm ?? 0, b.berm ?? 0) };
  }
  function heightAt(x, z) {
    const { y, base, u, along, berm } = find(x, z);
    return shape.heightAt(x, z, y, base, u, { along, berm });
  }

  function place({ x, z }) {
    const from = current === null ? null : samples[current].position;
    const lost = !from || Math.hypot(from.x - x, from.z - z) > LOST;
    current = nearestSample(samples, x, z, lost ? 0 : current, lost ? count : 8);
  }

  return {
    heightAt,
    reset() {
      current = null;
    },
    follow: place,
    /** Kohta radalla: along (m lähdöstä) ja u (m keskilinjasta oikealle). */
    placeAt: ({ x, z }) => find(x, z),
    levelAt: ({ x, z }) => (current === null ? 0 : heightAt(x, z)),
    /** Matka keskilinjasta ja pinta: powder on irtolumi ja ice jää 0…1. */
    surfaceAt({ x, z }) {
      const { u, index } = find(x, z);
      return { u, ...shape.surfaceAt(x, z, u, index, samples[index]) };
    },
    /** Uran syvyys pisteessä (m, miinus on alaspäin). */
    rutAt(x, z) {
      if (!shape.rutAt) return 0;
      const { u, along, berm, index } = find(x, z);
      return shape.rutAt(u, { along, berm }, samples[index]);
    },
    roughAt({ x, z }) {
      if (current === null) return 0;
      const { u, index } = find(x, z);
      return room.roughAt(Math.sign(u) || 1, index, Math.abs(u));
    },
    /** Kamera saa mennä irtolumen puolelle, muttei puihin. */
    keepInside(point) {
      if (current === null) return;
      const { u, index } = find(point.x, point.z);
      const over = u - Math.min(Math.max(u, -shape.hard), shape.hard);
      point.x -= samples[index].right.x * over;
      point.z -= samples[index].right.z * over;
    },
    /** Päivittää pinnan ja työntää ajoneuvon pehmeästi takaisin, jos se on kaukana uralta. */
    collide(ride, dt) {
      place(ride);
      const { u, index, along } = find(ride.x, ride.z);
      const { powder, ice } = shape.surfaceAt(ride.x, ride.z, u, index, samples[index]);
      ride.powder = powder;
      ride.ice = ice;
      const past = Math.abs(u) - (shape.softAt?.(Math.sign(u), along) ?? shape.soft);
      if (past <= 0) return;
      const { right } = samples[index];
      const inward = -Math.sign(u);
      const [nx, nz] = [right.x * inward, right.z * inward];
      const velocity = velocityOf(ride);
      const outward = Math.max(-(velocity.x * nx + velocity.z * nz), 0);
      const contact = ride.air > 0 ? 0.35 : 1; // reunan yli lentävä kelkka putoaa hankeen
      let push = (PUSH * past + SINK * past * outward) * contact * dt;
      const over = Math.abs(u) - shape.hard;
      if (over > 0) {
        ride.x += nx * over;
        ride.z += nz * over;
        push = Math.max(push, outward);
        // Reunaa pitkin jatkava vauhti ei saa kasvaa siitä, mitä se oli ennen osumaa.
        const { tangent } = samples[index];
        const slide = velocity.x * tangent.x + velocity.z * tangent.z;
        const kept = Math.min(Math.abs(slide) + outward * glance, gains ? Infinity : Math.hypot(velocity.x, velocity.z)) - Math.abs(slide);
        const gain = Math.max(kept, 0) * (slide < 0 && !gains ? -1 : 1);
        velocity.x += tangent.x * gain;
        velocity.z += tangent.z * gain;
      }
      velocity.x += nx * push;
      velocity.z += nz * push;
      const [sin, cos] = [Math.sin(ride.heading), Math.cos(ride.heading)];
      ride.speed = -sin * velocity.x - cos * velocity.z;
      ride.sideSpeed = -cos * velocity.x + sin * velocity.z;
      if (ride.speed > 3) ride.driftAngle = Math.atan2(ride.sideSpeed, ride.speed); // ajomalli jatkaa uuteen suuntaan
      // Keula kääntyy hangessa takaisin uran suuntaan.
      const { tangent } = samples[index];
      const way = Math.atan2(-tangent.x, -tangent.z) - ride.heading;
      const error = Math.atan2(Math.sin(way), Math.cos(way));
      if (Math.abs(error) < 2.7) ride.heading += error * Math.min(guide * past * dt, 0.5);
    },
  };
}
