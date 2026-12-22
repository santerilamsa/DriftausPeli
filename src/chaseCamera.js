import * as THREE from 'three';
import { TOP_SPEED } from './vehicle.js';

const DISTANCE = 6;
const HEIGHT = 2;
const TURN_RATE = 4.5; // kuinka nopeasti kamera kääntyy auton perään
const DRIFT_VIEW = 0.6; // 0 = kamera seuraa keulaa, 1 = kulkusuuntaa
const BASE_FOV = 60;

/** Auton takana kulkeva kamera, joka jää mutkissa hieman jälkeen. */
export function createChaseCamera() {
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 600);
  let heading = 0;
  let pull = 0;
  let time = 0;

  function place({ x, z }) {
    const distance = DISTANCE + pull;
    camera.position.set(x + Math.sin(heading) * distance, HEIGHT, z + Math.cos(heading) * distance);
    camera.lookAt(x - Math.sin(heading) * 4, 0.9, z - Math.cos(heading) * 4);
  }

  return {
    camera,
    snap(vehicle) {
      heading = vehicle.heading;
      pull = 0;
      place(vehicle);
    },
    /** Valikon taustakuva: auto etuviistosta, hitaasti keinuva kamera. */
    showcase({ x, z, heading: facing }, seconds) {
      const angle = facing + Math.PI + 0.7 + 0.3 * Math.sin(seconds * 0.2);
      const [ax, az] = [Math.sin(angle), Math.cos(angle)];
      // Leveällä ruudulla auto siirtyy oikealle valikon viereen.
      const shift = THREE.MathUtils.clamp(camera.aspect - 1, 0, 0.8) * 3.4;
      camera.fov = 50;
      camera.updateProjectionMatrix();
      camera.position.set(x + ax * 7.6, 1.6, z + az * 7.6);
      camera.lookAt(x - az * shift, 0.8, z + ax * shift);
    },
    update(vehicle, dt) {
      // Driftissä kamera katsoo enemmän kulkusuuntaan, joten auton kylki näkyy.
      const target = vehicle.heading + vehicle.driftAngle * DRIFT_VIEW;
      heading += (target - heading) * (1 - Math.exp(-TURN_RATE * dt));
      const speed = Math.min(Math.hypot(vehicle.speed, vehicle.sideSpeed) / TOP_SPEED, 1);
      pull += (speed * 1.2 - pull) * (1 - Math.exp(-3 * dt));
      camera.fov = BASE_FOV + speed * 14;
      camera.updateProjectionMatrix();
      place(vehicle);

      // Törmäyksen tärähdys
      time += dt;
      const shake = Math.min(vehicle.impact * 0.014, 0.16);
      camera.position.x += Math.sin(time * 71) * shake;
      camera.position.y += Math.sin(time * 93) * shake;
    },
  };
}
