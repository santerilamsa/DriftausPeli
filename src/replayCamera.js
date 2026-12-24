import { STEP } from './replayDirector.js';

const FOV = [15, 58]; // zoomin rajat
const FRAME = 6.4; // kuvan korkeus auton kohdalla (m), johon zoomi pyrkii
const WIDE = { side: 58, lead: 48, tail: 58 }; // mukana kulkevien kameroiden kuvakulmat

/** Pehmeä käyrä pisteiden kautta, jotta liikkuva kamera ei nyi autoon nähden. */
function curve(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/** Kuvaa uusinnan suunnitelluista paikoista (planShots tiedostossa replayDirector.js). */
export function createReplayCamera(camera, shots) {
  let current = 0;

  function placeAt({ points, from }, time) {
    const last = points.length / 3 - 1;
    const at = Math.min(Math.max((time - from) / STEP, 0), last);
    const i = Math.min(Math.floor(at), Math.max(last - 1, 0));
    const value = (n, axis) => points[Math.min(Math.max(n, 0), last) * 3 + axis];
    const part = at - i;
    const [x, y, z] = [0, 1, 2].map((axis) => (last === 0 ? points[axis] : curve(value(i - 1, axis), value(i, axis), value(i + 1, axis), value(i + 2, axis), part)));
    camera.position.set(x, y, z);
  }

  return {
    /** Siirtää kameran hetkeen time (s) ja palauttaa käynnissä olevan kuvan. */
    update({ x, y, z, climb, heading }, time) {
      while (current < shots.length - 1 && time >= shots[current].to) current++;
      const shot = shots[current];
      placeAt(shot, time);
      const { position } = camera;
      const distance = Math.hypot(x - position.x, y - position.y, z - position.z);
      // Mukana kulkeva kamera katsoo hieman keulan ohi, ja tien varren kamera autoa kohti.
      const ahead = shot.kind === 'tail' ? 3 : 0;
      camera.up.set(0, 1, 0);
      camera.lookAt(x - Math.sin(heading) * ahead, y + climb * ahead + 0.62, z - Math.cos(heading) * ahead);
      // Kapealla ruudulla auto mahtuu kuvaan vain, kun kuvakulma on suurempi.
      const frame = FRAME * Math.max(1.25 / camera.aspect, 1);
      const zoom = (2 * Math.atan(frame / (2 * distance)) * 180) / Math.PI;
      camera.fov = WIDE[shot.kind] ? WIDE[shot.kind] * Math.min(Math.max(1.1 / camera.aspect, 1), 1.6) : Math.min(Math.max(zoom, FOV[0]), FOV[1] * Math.min(Math.max(1.1 / camera.aspect, 1), 1.5));
      camera.updateProjectionMatrix();
      return shot;
    },
  };
}
