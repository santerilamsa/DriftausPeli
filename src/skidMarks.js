import * as THREE from 'three';
import { wheelPositions } from './vehicle.js';

const MAX_SEGMENTS = 4000; // vanhimmat jäljet katoavat, kun raja täyttyy
const SEGMENT_LENGTH = 0.35;
const HALF_WIDTH = 0.11;
const HEIGHT = 0.072; // tiemerkintöjen yläpuolella
const DARKNESS = 0.6;

const RUT_WIDTH = 0.15; // irtomaahan painuvan uran puolikas leveys
const ROLLING = 0.34; // uran voimakkuus, kun rengas vain vierii

/** Uran poikkileikkaus: tumma pohja, jossa on renkaan kuvio, ja reunoille puristuneet vaaleat harjanteet. */
function createRutTexture() {
  const [width, height] = [32, 32];
  const data = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const off = Math.abs((i + 0.5) / width - 0.5) * 2;
      const lug = off < 0.55 && (j + Math.floor(off * 9)) % 8 < 3 ? 0.2 : 0;
      const ridge = off > 0.6;
      const tone = ridge ? 1 : 0.3 + lug;
      data.set([255 * tone, 255 * tone, 255 * tone, 255 * (ridge ? Math.max(1 - Math.abs(off - 0.74) / 0.24, 0) * 0.55 : 0.95 - 0.5 * lug)], (j * width + i) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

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

  const rubber = new THREE.MeshBasicMaterial({
    color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  let ruts = null;
  const mesh = new THREE.Mesh(geometry, rubber);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  let next = 0;
  let count = 0;
  let trails = [null, null, null, null];
  let [half, least] = [HALF_WIDTH, 0];
  let faint = 1;

  /** Irtomaan ura saa valonsa kuten maa, joten se tarvitsee normaalit ja kuvan. */
  function createRuts() {
    const [normal, uv] = [new Float32Array(MAX_SEGMENTS * 12), new Float32Array(MAX_SEGMENTS * 8)];
    for (let i = 0; i < MAX_SEGMENTS * 4; i++) {
      normal[i * 3 + 1] = 1;
      uv.set([i % 2, (Math.floor(i / 2) % 2) * 0.5 + (Math.floor(i / 4) % 2) * 0.5], i * 2);
    }
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const material = new THREE.MeshLambertMaterial({ map: createRutTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    material.userData.ground = true;
    return material;
  }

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
    /** Asfaltissa jäljet ovat mustat, jäässä haaleammat ja sinertävät. rut painaa irtomaahan uran, joka syntyy myös vieriessä. verge on jäljen voimakkuus hiekkapientareella. */
    setStyle({ color = 0x000000, strength = 1, rut = false, verge = 1 } = {}) {
      faint = verge;
      if (rut) ruts ??= createRuts();
      mesh.material = rut ? ruts : rubber;
      [half, least] = rut ? [RUT_WIDTH, ROLLING] : [HALF_WIDTH, 0];
      mesh.material.color.set(color);
      mesh.material.opacity = strength;
    },
    clear() {
      next = count = 0;
      trails = [null, null, null, null];
      geometry.setDrawRange(0, 0);
    },
    update(vehicle, roughAt = () => 0) {
      wheelPositions(vehicle).forEach(({ x, y, z, front }, i) => {
        const slide = Math.max(front ? vehicle.frontSlide : vehicle.rearSlide, least);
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

        const sx = (-dz / distance) * half;
        const sz = (dx / distance) * half;
        const edge = { y, left: [x - sx, z - sz], right: [x + sx, z + sz], alpha: slide * DARKNESS * (faint < 1 && roughAt({ x, z }) > 0.05 ? faint : 1) };
        // Jälki alkaa pehmeästi läpinäkyvästä.
        const from = last.edge
          ?? { y: last.y, left: [last.x - sx, last.z - sz], right: [last.x + sx, last.z + sz], alpha: 0 };
        addSegment(from, edge);
        trails[i] = { x, y, z, edge };
      });
    },
  };
}
