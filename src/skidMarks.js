import * as THREE from 'three';
import { wheelPositions } from './vehicle.js';

const MAX_SEGMENTS = 4000; // vanhimmat jäljet katoavat, kun raja täyttyy
const SEGMENT_LENGTH = 0.35;
const HALF_WIDTH = 0.11;
const HEIGHT = 0.072; // tiemerkintöjen yläpuolella
const DARKNESS = 0.6;

/** Renkaiden asfalttiin jättämät tummat jäljet yhtenä piirtokutsuna. */
export function createSkidMarks() {
  const positions = new Float32Array(MAX_SEGMENTS * 12);
  const colors = new Float32Array(MAX_SEGMENTS * 16).fill(1); // alfa kertoo jäljen voimakkuuden, väri tulee materiaalista
  const indices = new Uint32Array(MAX_SEGMENTS * 6);
  for (let i = 0; i < MAX_SEGMENTS; i++) {
    const v = i * 4;
    indices.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
  }

  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setDrawRange(0, 0);

  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  let next = 0;
  let count = 0;
  let trails = [null, null, null, null];

  function addSegment(from, to) {
    const v = next * 4;
    [from.left, from.right, to.left, to.right].forEach(([x, z], i) => position.setXYZ(v + i, x, (i < 2 ? from.y : to.y) + HEIGHT, z));
    [from.alpha, from.alpha, to.alpha, to.alpha].forEach((alpha, i) => color.setW(v + i, alpha));
    position.addUpdateRange(v * 3, 12);
    color.addUpdateRange(v * 4, 16);
    position.needsUpdate = color.needsUpdate = true;
    next = (next + 1) % MAX_SEGMENTS;
    count = Math.min(count + 1, MAX_SEGMENTS);
    geometry.setDrawRange(0, count * 6);
  }

  return {
    object: mesh,
    /** Asfaltissa jäljet ovat mustat, jäässä haaleammat ja sinertävät. */
    setStyle({ color = 0x000000, strength = 1 } = {}) {
      mesh.material.color.set(color);
      mesh.material.opacity = strength;
    },
    clear() {
      next = count = 0;
      trails = [null, null, null, null];
      geometry.setDrawRange(0, 0);
    },
    update(vehicle) {
      wheelPositions(vehicle).forEach(({ x, y, z, front }, i) => {
        const slide = front ? vehicle.frontSlide : vehicle.rearSlide;
        const last = trails[i];
        if (slide < 0.08) {
          trails[i] = null;
          return;
        }
        if (!last) {
          trails[i] = { x, y, z, edge: null };
          return;
        }
        const dx = x - last.x;
        const dz = z - last.z;
        const distance = Math.hypot(dx, dz);
        if (distance < SEGMENT_LENGTH) return;

        const sx = (-dz / distance) * HALF_WIDTH;
        const sz = (dx / distance) * HALF_WIDTH;
        const edge = { y, left: [x - sx, z - sz], right: [x + sx, z + sz], alpha: slide * DARKNESS };
        // Jälki alkaa pehmeästi läpinäkyvästä.
        const from = last.edge
          ?? { y: last.y, left: [last.x - sx, last.z - sz], right: [last.x + sx, last.z + sz], alpha: 0 };
        addSegment(from, edge);
        trails[i] = { x, y, z, edge };
      });
    },
  };
}
