import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_WIDTH } from './road.js';

const TREE_COUNT = 2000;
const FOREST_CHUNKS = 20;
const LAMP_SPACING = 28; // näytepisteitä lamppujen välissä
const LAMP_HEIGHT = 7.5;
const LAMP_BRIGHTNESS = 420;
const REAL_LIGHTS = 2; // oikeat valot seuraavat autoa, muut lamput ovat kevyitä valeita

// Siemenellinen satunnaisuus: metsä on joka latauksella sama.
function createRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGround() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200),
    new THREE.MeshLambertMaterial({ color: 0x1a2417 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-120, 0, -50);
  ground.receiveShadow = true;
  return ground;
}

export function createForest({ samples }) {
  const random = createRandom(7);
  const clearance = ROAD_WIDTH / 2 + 5;
  const isClear = (x, z) =>
    samples.every(({ position }) => Math.hypot(position.x - x, position.z - z) > clearance);

  const trunkGeometry = new THREE.CylinderGeometry(0.14, 0.26, 1, 5, 1, true).translate(0, 0.5, 0);
  const trunkMaterial = new THREE.MeshLambertMaterial({ color: 0x3a2c20 });
  const needleGeometry = mergeGeometries([
    { radius: 1.9, height: 0.3, y: 0.12 },
    { radius: 1.6, height: 0.28, y: 0.27 },
    { radius: 1.3, height: 0.26, y: 0.42 },
    { radius: 0.95, height: 0.24, y: 0.57 },
    { radius: 0.6, height: 0.28, y: 0.72 },
  ].map(({ radius, height, y }) =>
    new THREE.ConeGeometry(radius, height, 8).translate(0, y + height / 2, 0)));
  const needleMaterial = new THREE.MeshLambertMaterial({ flatShading: true });

  // Metsä jaetaan lohkoihin, jotta kameran ulkopuolella olevat puut jäävät piirtämättä.
  const chunks = Array.from({ length: FOREST_CHUNKS }, () => []);
  const dummy = new THREE.Object3D();
  for (let planted = 0; planted < TREE_COUNT;) {
    // Puut sijoitetaan tien läheisyyteen, missä pelaaja ne näkee.
    const sampleIndex = Math.floor(random() * samples.length);
    const { position, right } = samples[sampleIndex];
    const offset = (random() < 0.5 ? -1 : 1) * (clearance + random() ** 1.5 * 55);
    const x = position.x + right.x * offset;
    const z = position.z + right.z * offset;
    if (!isClear(x, z)) continue;

    const width = 0.8 + random() * 0.6;
    dummy.position.set(x, 0, z);
    dummy.rotation.y = random() * Math.PI * 2;
    dummy.scale.set(width, 9 + random() * 9, width);
    dummy.updateMatrix();
    chunks[Math.floor((sampleIndex / samples.length) * FOREST_CHUNKS)].push({
      matrix: dummy.matrix.clone(),
      color: new THREE.Color().setHSL(0.3 + random() * 0.06, 0.3, 0.13 + random() * 0.07),
    });
    planted++;
  }

  const group = new THREE.Group();
  for (const trees of chunks) {
    const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, trees.length);
    const needles = new THREE.InstancedMesh(needleGeometry, needleMaterial, trees.length);
    trees.forEach(({ matrix, color }, i) => {
      trunks.setMatrixAt(i, matrix);
      needles.setMatrixAt(i, matrix);
      needles.setColorAt(i, color);
    });
    group.add(trunks, needles);
  }
  return group;
}

function createGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function createLamps({ samples }) {
  const group = new THREE.Group();
  const lampColor = 0xdce9ff;
  const metal = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.6 });
  const bulb = new THREE.MeshBasicMaterial({ color: lampColor });
  const glowTexture = createGlowTexture();
  const glow = new THREE.SpriteMaterial({
    map: glowTexture, color: lampColor, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const pool = new THREE.MeshBasicMaterial({
    map: glowTexture, color: lampColor, transparent: true, opacity: 0.16,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });

  const poleGeometry = new THREE.CylinderGeometry(0.07, 0.11, LAMP_HEIGHT, 8);
  const armGeometry = new THREE.BoxGeometry(2.4, 0.09, 0.09);
  const headGeometry = new THREE.BoxGeometry(0.8, 0.1, 0.28);
  const poolGeometry = new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2);

  const heads = [];
  let lampIndex = 0;
  for (let i = 8; i < samples.length; i += LAMP_SPACING, lampIndex++) {
    const { position, right } = samples[i];
    const side = lampIndex % 2 === 0 ? 1 : -1;

    // Lampun paikallinen +x osoittaa tielle päin.
    const lamp = new THREE.Group();
    lamp.position.copy(position).addScaledVector(right, side * (ROAD_WIDTH / 2 + 2.1));
    lamp.rotation.y = Math.atan2(side * right.z, -side * right.x);

    const pole = new THREE.Mesh(poleGeometry, metal);
    pole.position.y = LAMP_HEIGHT / 2;
    const arm = new THREE.Mesh(armGeometry, metal);
    arm.position.set(1.2, LAMP_HEIGHT, 0);
    const head = new THREE.Mesh(headGeometry, bulb);
    head.position.set(2.6, LAMP_HEIGHT - 0.06, 0);
    const halo = new THREE.Sprite(glow);
    halo.position.copy(head.position);
    halo.scale.setScalar(3);
    lamp.add(pole, arm, head, halo);

    const spot = new THREE.Mesh(poolGeometry, pool);
    spot.position.set(4.5, 0.08, 0);
    lamp.add(spot);
    group.add(lamp);

    lamp.updateMatrix();
    heads.push({
      light: new THREE.Vector3(2.6, LAMP_HEIGHT - 0.2, 0).applyMatrix4(lamp.matrix),
      target: new THREE.Vector3(4.5, 0, 0).applyMatrix4(lamp.matrix),
    });
  }

  const lights = Array.from({ length: REAL_LIGHTS }, () => {
    const light = new THREE.SpotLight(lampColor, 0, 32, 1.15, 0.8, 2);
    group.add(light, light.target);
    return light;
  });

  /** Siirtää oikeat valot autoa lähimpiin lamppuihin. Valo himmenee ennen vaihtoa, joten vaihto ei välähdä. */
  function update({ x, z }) {
    const nearest = heads
      .map((head) => ({ head, distance: Math.hypot(head.target.x - x, head.target.z - z) }))
      .sort((a, b) => a.distance - b.distance);
    lights.forEach((light, i) => {
      const { head, distance } = nearest[i];
      const { distance: next } = nearest[REAL_LIGHTS];
      light.position.copy(head.light);
      light.target.position.copy(head.target);
      light.intensity = LAMP_BRIGHTNESS * THREE.MathUtils.clamp((next - distance) / 10, 0, 1);
    });
  }

  /** Katuvalojen kirkkaus kohdassa (x, z) välillä 0–1. */
  const brightnessAt = (x, z) => heads.reduce((brightest, { target }) =>
    Math.max(brightest, Math.exp(-((target.x - x) ** 2 + (target.z - z) ** 2) / 90)), 0);

  return { object: group, update, brightnessAt };
}
