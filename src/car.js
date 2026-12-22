import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  AXLE, FRONT, REAR, WHEEL_RADIUS, createBodyGeometry, createCabinGeometries, createDeckStripe,
  createSeamGeometry, createSideStripe, sideX,
} from './carBody.js';

const TRACK = 0.77; // pyörän keskikohdan etäisyys auton keskilinjasta

/** Pieni valostudio, josta maalipinta ja lasit saavat heijastuksensa. */
function createReflections(renderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x0a1220);
  const panel = (color, brightness, width, depth, x, y, z) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(brightness), side: THREE.DoubleSide }),
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
  };
  panel(0xdce9ff, 7, 1.2, 9, 5, 6, 0);
  panel(0xdce9ff, 5, 1.2, 9, -6, 5, 2);
  panel(0x7f9fd0, 1.2, 16, 2, 0, 2.5, 10);
  panel(0x7f9fd0, 1, 16, 2, 0, 2.5, -10);

  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(studio, 0.02);
  generator.dispose();
  return texture;
}

/** Kerää osat materiaaleittain ja yhdistää ne, jotta auto piirtyy muutamalla piirtokutsulla. */
class PartCollector {
  parts = new Map();

  add(geometry, material, x = 0, y = 0, z = 0) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.deleteAttribute('uv');
    part.translate(x, y, z);
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(part);
  }

  box(w, h, d, material, x, y, z) {
    this.add(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  }

  /** Auton pituussuuntainen lieriö. */
  disc(radius, depth, material, x, y, z) {
    this.add(new THREE.CylinderGeometry(radius, radius, depth, 28).rotateX(Math.PI / 2), material, x, y, z);
  }

  build() {
    const group = new THREE.Group();
    for (const [material, geometries] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      mesh.castShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

function createWheel(side, m) {
  const parts = new PartCollector();
  // Profiilit pyöräytetään y-akselin ympäri ja käännetään niin, että +y osoittaa autosta ulos.
  const outward = (geometry) => geometry.rotateZ(-side * Math.PI / 2);
  const lathe = (profile, segments = 40) =>
    outward(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments));

  const R = WHEEL_RADIUS;
  parts.add(lathe([
    [0.23, -0.12], [R - 0.03, -0.125], [R - 0.005, -0.1], [R, -0.07],
    [R, 0.07], [R - 0.005, 0.1], [R - 0.03, 0.125], [0.23, 0.12],
  ]), m.rubber);
  parts.add(lathe([[0.2, -0.11], [0.21, 0.06], [0.225, 0.1], [0.242, 0.125], [0.248, 0.118]]), m.rim);
  parts.add(outward(new THREE.CylinderGeometry(0.215, 0.215, 0.01, 28).translate(0, -0.06, 0)), m.dark);
  parts.add(outward(new THREE.CylinderGeometry(0.165, 0.165, 0.02, 28).translate(0, 0.01, 0)), m.steel);
  parts.add(outward(new THREE.CylinderGeometry(0.05, 0.06, 0.05, 20).translate(0, 0.08, 0)), m.rim);
  parts.add(outward(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 16).translate(0, 0.112, 0)), m.dark);

  // Kuusi puolaa
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.BoxGeometry(0.19, 0.035, 0.05)
      .translate(0.13, 0.085, 0)
      .rotateY((i / 6) * Math.PI * 2);
    parts.add(outward(spoke), m.rim);
  }
  return parts.build();
}

function createPlate(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  context.fillStyle = '#c9ccd0';
  context.fillRect(0, 0, 256, 64);
  context.fillStyle = '#15181c';
  context.font = 'bold 46px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 128, 35);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.115),
    new THREE.MeshBasicMaterial({ map, color: 0x8a8a8a }),
  );
}

/** Vinoraidat, jotka levenevät ja nousevat perää kohti. */
function addLivery(parts, m, side) {
  const rows = [
    { y: 0.29, height: 0.1, from: -0.85 },
    { y: 0.42, height: 0.11, from: -0.45 },
    { y: 0.56, height: 0.12, from: 0.0 },
  ];
  for (const { y, height, from } of rows) {
    for (let z = from; z < 0.8; z += 0.2) {
      const width = 0.07 + 0.07 * ((z + 0.85) / 1.65);
      parts.add(createSideStripe(side, z, width, y, height, 0.09), m.stripe);
    }
    for (const z of [1.78, 1.96]) parts.add(createSideStripe(side, z, 0.13, y, height, 0.09), m.stripe);
  }
  for (let z = 0.8; z < 2; z += 0.2) parts.add(createSideStripe(side, z, 0.15, 0.735, 0.1, 0.08), m.stripe);

  const [inner, outer] = side > 0 ? [0.1, 0.34] : [-0.34, -0.1];
  parts.add(createDeckStripe(inner, outer, -2.2, -0.96), m.stripe);
  parts.add(createDeckStripe(inner, outer, 1.6, 2.22), m.stripe);
}

function addSideDetails(parts, m, side) {
  // Oven saumat, kahva, helma ja peili
  parts.add(createSeamGeometry([
    [-0.72, 0.8], [-0.74, 0.55], [-0.7, 0.32], [-0.6, 0.3], [0.35, 0.3], [0.5, 0.33], [0.62, 0.55], [0.6, 0.83],
  ], side), m.dark);
  parts.add(createSeamGeometry([[-1.9, 0.6], [-1.78, 0.6]], side, 0.03), m.amber);
  parts.box(0.02, 0.028, 0.17, m.dark, side * (sideX(0.45, 0.76) + 0.004), 0.76, 0.45);
  parts.box(0.07, 0.09, 1.86, m.dark, side * 0.82, 0.21, 0);
  parts.box(0.12, 0.03, 0.05, m.dark, side * 0.79, 0.97, -0.55);
  parts.add(new THREE.SphereGeometry(1, 20, 14).scale(0.1, 0.065, 0.06), m.paint, side * 0.9, 1.0, -0.55);
  parts.add(new THREE.CircleGeometry(1, 20).scale(0.08, 0.048, 1), m.glass, side * 0.9, 1.0, -0.488);

  // Takavalot: punainen rengas, tumma väli ja kirkas keskusta
  for (const [x, radius] of [[0.62, 0.11], [0.35, 0.095]]) {
    parts.disc(radius + 0.014, 0.03, m.dark, side * x, 0.74, REAR);
    parts.disc(radius, 0.04, m.tail, side * x, 0.74, REAR);
    parts.disc(radius * 0.62, 0.046, m.tailDark, side * x, 0.74, REAR);
    parts.disc(radius * 0.34, 0.052, m.tailCore, side * x, 0.74, REAR);
  }
  // Pakoputken pää
  parts.add(new THREE.LatheGeometry(
    [[0.04, -0.1], [0.045, 0.06], [0.055, 0.06], [0.055, -0.1]].map(([r, y]) => new THREE.Vector2(r, y)), 24,
  ).rotateX(Math.PI / 2), m.steel, side * 0.48, 0.27, REAR + 0.02);
  parts.disc(0.042, 0.02, m.dark, side * 0.48, 0.27, REAR + 0.03);

  // Ajovalot: tumma kotelo ja kaksi linssiä
  parts.box(0.36, 0.13, 0.06, m.dark, side * 0.46, 0.59, FRONT);
  for (const x of [0.37, 0.55]) {
    parts.disc(0.052, 0.03, m.steel, side * x, 0.59, FRONT - 0.03);
    parts.disc(0.042, 0.04, m.head, side * x, 0.59, FRONT - 0.03);
  }
}

/** Auto, jonka keula osoittaa paikalliseen -z-suuntaan ja renkaat ovat tasolla y = 0. */
export function createCar(renderer) {
  const envMap = createReflections(renderer);
  const m = {
    paint: new THREE.MeshStandardMaterial({ color: 0xb4bac4, roughness: 0.26, metalness: 0.5, envMap }),
    stripe: new THREE.MeshStandardMaterial({ color: 0x0f45c4, roughness: 0.3, metalness: 0.3, envMap }),
    glass: new THREE.MeshStandardMaterial({ color: 0x06090d, roughness: 0.06, metalness: 0.6, envMap, envMapIntensity: 0.8 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xd9a520, roughness: 0.3, metalness: 0.6, envMap }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.3, metalness: 0.8, envMap }),
    dark: new THREE.MeshLambertMaterial({ color: 0x101216 }),
    rubber: new THREE.MeshLambertMaterial({ color: 0x0e0e10, side: THREE.DoubleSide }),
    tail: new THREE.MeshBasicMaterial({ color: 0xff2412 }),
    tailDark: new THREE.MeshBasicMaterial({ color: 0x5a0805 }),
    tailCore: new THREE.MeshBasicMaterial({ color: 0xff7a55 }),
    amber: new THREE.MeshBasicMaterial({ color: 0xc86a10 }),
    head: new THREE.MeshBasicMaterial({ color: 0xf4f8ff }),
  };
  m.rim.side = m.steel.side = THREE.DoubleSide;

  const parts = new PartCollector();
  parts.add(createBodyGeometry(), m.paint);
  const cabin = createCabinGeometries();
  parts.add(cabin.glass, m.glass);
  parts.add(cabin.paint, m.paint);

  // Pohja ja pyöräkotelot peittävät korin sisäpuolen
  parts.box(1.1, 0.4, 4.3, m.dark, 0, 0.42, 0);
  parts.box(1.6, 0.3, 1.9, m.dark, 0, 0.38, 0);

  // Keula: maski, ilmanotto ja etulippa
  parts.box(0.46, 0.09, 0.04, m.dark, 0, 0.6, FRONT);
  parts.box(0.96, 0.15, 0.04, m.dark, 0, 0.37, FRONT);
  parts.box(1.42, 0.04, 0.26, m.dark, 0, 0.21, FRONT + 0.06);

  // Perä: diffuusori, takaluukun sauma ja siipi
  parts.box(1.42, 0.13, 0.06, m.dark, 0, 0.28, REAR);
  for (const x of [-0.24, -0.08, 0.08, 0.24]) parts.box(0.015, 0.12, 0.16, m.dark, x, 0.25, REAR + 0.02);
  parts.box(1.5, 0.008, 0.012, m.dark, 0, 0.875, REAR);
  const wing = new THREE.Shape()
    .moveTo(-0.15, 0).quadraticCurveTo(-0.1, 0.035, 0.02, 0.03)
    .lineTo(0.16, 0.045).lineTo(0.16, 0.03).quadraticCurveTo(0, -0.01, -0.15, 0);
  parts.add(
    new THREE.ExtrudeGeometry(wing, { depth: 1.54, bevelEnabled: false }).rotateY(-Math.PI / 2),
    m.paint, 0.77, 1.17, 2.02,
  );
  for (const side of [-1, 1]) {
    parts.box(0.025, 0.1, 0.34, m.paint, side * 0.775, 1.19, 2.02);
    parts.box(0.035, 0.2, 0.13, m.paint, side * 0.58, 1.08, 2.0);
    addSideDetails(parts, m, side);
    addLivery(parts, m, side);
  }

  const car = new THREE.Group();
  car.add(parts.build());

  const plate = createPlate('DRIFT-1');
  plate.position.set(0, 0.52, REAR + 0.012);
  car.add(plate);

  for (const side of [-1, 1]) {
    for (const z of [-AXLE, AXLE]) {
      const wheel = createWheel(side, m);
      wheel.position.set(side * TRACK, WHEEL_RADIUS, z);
      car.add(wheel);
    }
  }

  // Molempien ajovalojen yhteinen valokeila
  const beam = new THREE.SpotLight(0xe8f0ff, 900, 70, 0.45, 0.7, 1.8);
  beam.position.set(0, 0.62, FRONT - 0.1);
  beam.target.position.set(0, 0, -18);
  car.add(beam, beam.target);

  // Takavalojen punainen hehku asfalttiin
  const tailGlow = new THREE.PointLight(0xff2a14, 1.6, 6, 2);
  tailGlow.position.set(0, 0.5, 3.4);
  car.add(tailGlow);

  return car;
}
