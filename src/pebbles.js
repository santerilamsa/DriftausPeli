import * as THREE from 'three';
import { velocityOf, wheelPositions } from './vehicle.js';

const MOST = 56; // kiviä ilmassa yhtä aikaa
const RATE = 46; // kiveä sekunnissa täydessä luisussa
const GRAVITY = 9.8;

/** Luisuvien takarenkaiden alta lentävät kivet yhtenä piirtokutsuna. */
export function createPebbles() {
  const mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x8d8173 }), MOST);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.count = 0;
  const [matrix, spot, spin, size, axis] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()];
  let stones = [];
  let pending = 0;
  let enabled = false;

  function launch({ x, y, z }, velocity, slide) {
    const angle = Math.random() * Math.PI * 2;
    const [away, share] = [0.6 + Math.random() * 2.6 * slide, 0.15 + Math.random() * 0.45];
    stones.push({
      x, y: y + 0.08, z, ground: y,
      vx: velocity.x * share + Math.cos(angle) * away,
      vy: 1.2 + Math.random() ** 2 * 4.6 * slide,
      vz: velocity.z * share + Math.sin(angle) * away,
      size: 0.018 + Math.random() ** 3 * 0.055,
      turn: angle, whirl: 6 + Math.random() * 16, age: 0,
    });
  }

  return {
    object: mesh,
    /** color on kivien väri, tai null kentillä, joilla kivet eivät lennä. */
    setStyle(color) {
      enabled = mesh.visible = color !== null;
      if (enabled) mesh.material.color.set(color);
      this.clear();
    },
    setVisible(visible) {
      mesh.visible = enabled && visible;
    },
    clear() {
      stones = [];
      pending = mesh.count = 0;
    },
    update(vehicle, dt) {
      if (!enabled || dt <= 0) return;
      const speed = Math.hypot(vehicle.speed, vehicle.sideSpeed);
      if (speed > 4 && vehicle.rearSlide > 0.2) pending += RATE * vehicle.rearSlide * Math.min(speed / 16, 1) * dt;
      if (pending >= 1) {
        const rear = wheelPositions(vehicle).filter((wheel) => !wheel.front);
        const velocity = velocityOf(vehicle);
        for (; pending >= 1; pending--) if (stones.length < MOST) launch(rear[Math.floor(Math.random() * rear.length)], velocity, vehicle.rearSlide);
      }
      for (const stone of stones) {
        stone.age += dt;
        stone.vy -= GRAVITY * dt;
        stone.x += stone.vx * dt;
        stone.y += stone.vy * dt;
        stone.z += stone.vz * dt;
        if (stone.y < stone.ground + stone.size && stone.vy < 0) {
          // Kivi pomppaa matalasti ja pysähtyy.
          stone.y = stone.ground + stone.size;
          stone.vy *= -0.32;
          stone.vx *= 0.55;
          stone.vz *= 0.55;
          stone.whirl *= 0.5;
        }
      }
      stones = stones.filter(({ age }) => age < 1.6);
      stones.forEach(({ x, y, z, size: radius, turn, whirl, age }, i) => {
        axis.set(Math.cos(turn), 0.3, Math.sin(turn)).normalize();
        mesh.setMatrixAt(i, matrix.compose(spot.set(x, y, z), spin.setFromAxisAngle(axis, whirl * age), size.setScalar(radius * Math.min((1.6 - age) * 5, 1))));
      });
      mesh.count = stones.length;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
