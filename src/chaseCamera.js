import * as THREE from 'three';
import { TOP_SPEED, velocityOf } from './vehicle.js';

const REACH = 600; // näin kauas nähdään (m), ellei kentällä ole avomerta
const TURN_RATE = 4.5; // kuinka nopeasti kamera kääntyy auton perään
const DRIFT_VIEW = 0.6; // 0 = kamera seuraa keulaa, 1 = kulkusuuntaa
const FULL_RUSH = TOP_SPEED * 0.8; // tässä vauhdissa vaikutus on täysi (m/s)

// Vauhdissa kuvakulma levenee ja kamera laskeutuu lähemmäs: auto pysyy samankokoisena, mutta reunat syöksyvät ohi.
const FOV = [58, 82];
const DISTANCE = [6.2, 5.2];
const HEIGHT = [2.05, 1.5];

const DRIFT_ROOM = 1.5; // lisää etäisyyttä luisussa, jotta poikittainen auto mahtuu kuvaan
const PULL = 0.075; // metriä jokaista kiihtyvyyden m/s² kohti
const ROLL = 0.0045; // kallistus radiaaneina jokaista sivunopeuden m/s kohti
const MAX_ROLL = 0.055;

/** Pehmeä satunnainen heilunta välillä -1…1. */
const sway = (time, seed) => (Math.sin(time * 7.3 + seed) + Math.sin(time * 12.7 + seed * 2.1) + Math.sin(time * 19.1 + seed * 3.7)) / 3;

/** Auton takana kulkeva kamera, joka jää kiihdytyksessä jälkeen, kallistuu luisussa ja tärisee vauhdissa. */
export function createChaseCamera() {
  const camera = new THREE.PerspectiveCamera(FOV[0], 1, 0.1, REACH);
  const { lerp, clamp } = THREE.MathUtils;
  let heading = 0;
  let rush = 0; // vauhdin tuntu 0…1
  let acceleration = 0;
  let previousSpeed = 0;
  let room = 0;
  let roll = 0;
  let time = 0;
  let level = null; // tasattu korkeus ja maan kaltevuus, kun näkymä on vakaa (view.steady)
  let slope = 0;
  let soar = 0; // 0…1; kuinka paljon kamera on noussut ajoneuvon mukana ilmaan (view.soar)
  const free = new THREE.Vector3();
  let view = { distance: 0, height: 0, lift: 0 }; // ajoneuvon poikkeamat (rides.js)

  function place({ x, y, z, climb, air = 0 }, barriers, dt = 0) {
    const distance = lerp(...DISTANCE, rush) + acceleration * PULL + room - view.distance;
    camera.position.set(x + Math.sin(heading) * distance, lerp(...HEIGHT, rush) + view.height, z + Math.cos(heading) * distance);
    let aim = y;
    barriers?.keepInside(camera.position);
    // Hypyssä kamera nousee osan matkasta mukana, joten lento näkyy.
    const below = barriers?.levelAt(camera.position) ?? y;
    if (view.steady) {
      // Hyppyrillä ja aallokossa kamera ei seuraa jokaista kumpua, vaan liukuu niiden yli maan pinnan yläpuolella.
      const ease = level === null ? 1 : 1 - Math.exp(-view.steady * dt);
      const wanted = (y + below) / 2;
      level = (level ?? wanted) + (wanted - (level ?? wanted)) * ease;
      slope += (climb - slope) * ease;
      const over = camera.position.y;
      camera.position.y = Math.max(level + over, below + 0.9);
      aim = (y + level) / 2 + slope * 4;
    } else {
      camera.position.y += below + view.lift * air;
      aim = y + climb * 4 * (view.climb ?? 1);
    }
    if (view.soar) {
      soar += ((air > 0 ? clamp(air / 2, 0, 1) : 0) - soar) * (1 - Math.exp(-view.soar * dt));
      free.copy(camera.position).setY(Math.max(y + lerp(...HEIGHT, rush) + view.height, below + 0.9));
    }
    barriers?.film?.(camera.position); // aallon alla kamera pysyy putken sisällä (surfGround.js)
    if (view.soar) camera.position.lerp(free, soar); // korkeassa lennossa huuli jää kameran alle
    camera.lookAt(x - Math.sin(heading) * 4, aim + 0.95, z - Math.cos(heading) * 4);
    camera.fov = lerp(...FOV, rush);
    camera.updateProjectionMatrix();
  }

  return {
    camera,
    /** Ajoneuvon oma näkymä: { distance, height, lift, climb, soar }, joista climb on osuus, jolla katse seuraa ylämäkeä, ja soar nopeus (1/s), jolla kamera nousee lennon mukana. Autoilla sitä ei ole. */
    setView(next) {
      view = next ?? { distance: 0, height: 0, lift: 0 };
    },
    /** Kuinka kauas kentällä näkee (m). */
    setReach(far = REACH) {
      camera.far = far;
      camera.updateProjectionMatrix();
    },
    snap(vehicle) {
      heading = vehicle.heading;
      rush = acceleration = previousSpeed = room = roll = soar = 0;
      level = null;
      place(vehicle);
    },
    /** Valikon taustakuva: auto etuviistosta, hitaasti keinuva kamera. */
    showcase({ x, y, z, heading: facing }, seconds) {
      const angle = facing + Math.PI + 0.7 + 0.3 * Math.sin(seconds * 0.2);
      const [ax, az] = [Math.sin(angle), Math.cos(angle)];
      // Leveällä ruudulla auto siirtyy oikealle valikon viereen.
      const shift = clamp(camera.aspect - 1, 0, 0.8) * 3.4;
      camera.fov = 50;
      camera.updateProjectionMatrix();
      camera.position.set(x + ax * 7.6, y + 1.6, z + az * 7.6);
      camera.lookAt(x - az * shift, y + 0.8, z + ax * shift);
    },
    update(vehicle, dt, barriers = null) {
      const ease = (rate) => 1 - Math.exp(-rate * dt);
      // Driftissä kamera katsoo enemmän kulkusuuntaan, joten auton kylki näkyy.
      const direct = vehicle.heading + vehicle.driftAngle * DRIFT_VIEW;
      const target = barriers?.gaze?.(direct, vehicle) ?? direct;
      heading += (target - heading) * ease(TURN_RATE);

      const speed = Math.hypot(vehicle.speed, vehicle.sideSpeed);
      rush += (Math.min(speed / FULL_RUSH, 1) ** 1.4 - rush) * ease(3.5);
      acceleration += (clamp((speed - previousSpeed) / dt, -5, 9) - acceleration) * ease(4);
      previousSpeed = speed;
      room += (Math.min(Math.abs(vehicle.driftAngle) / 0.6, 1) * DRIFT_ROOM - room) * ease(4);

      // Kallistus sen mukaan, kuinka nopeasti auto liukuu kuvassa sivulle
      const velocity = velocityOf(vehicle);
      const slide = velocity.x * Math.cos(heading) - velocity.z * Math.sin(heading);
      roll += (clamp(slide * ROLL, -MAX_ROLL, MAX_ROLL) - roll) * ease(5);
      place(vehicle, barriers, dt);

      // Tien tärinä kasvaa vauhdin mukana ja on pientareella kovempaa. Törmäys tärähtää erikseen.
      time += dt;
      const rough = barriers?.roughAt(vehicle) ?? 0;
      const rumble = rush ** 2 * 0.018 + rough * Math.min(speed / 15, 1) * 0.035;
      const hit = Math.min(vehicle.impact * 0.016, 0.18);
      camera.position.x += sway(time * 1.6, 1) * rumble + Math.sin(time * 71) * hit;
      camera.position.y += sway(time * 2.1, 5) * rumble + Math.sin(time * 93) * hit;
      camera.rotateZ(roll + sway(time, 9) * rumble * 0.12 + Math.sin(time * 61) * hit * 0.12);
    },
  };
}
