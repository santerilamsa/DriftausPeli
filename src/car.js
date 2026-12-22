import * as THREE from 'three';

const WIDTH = 1.78;
const WHEEL_RADIUS = 0.33;
const AXLE = 1.35; // akselien etäisyys keskeltä

/** Korin sivuprofiili (x = pituus, keula miinuspuolella) pursotettuna auton leveydelle. */
function createBodyGeometry() {
  const bevel = 0.05;
  const arch = WHEEL_RADIUS + 0.06;
  const bottom = 0.22;
  const archAngle = Math.asin((WHEEL_RADIUS - bottom) / arch);

  const shape = new THREE.Shape();
  shape.moveTo(-2.2, bottom);
  for (const x of [-AXLE, AXLE]) {
    shape.absarc(x, WHEEL_RADIUS, arch, Math.PI + archAngle, -archAngle, true);
  }
  shape.lineTo(2.2, bottom + 0.04);
  shape.lineTo(2.24, 0.62);
  shape.lineTo(2.16, 0.94);
  shape.lineTo(1.3, 0.97);
  shape.lineTo(-0.75, 0.9);
  shape.lineTo(-2.0, 0.74);
  shape.lineTo(-2.24, 0.6);
  shape.closePath();

  return new THREE.ExtrudeGeometry(shape, {
    depth: WIDTH - bevel * 2, bevelThickness: bevel, bevelSize: 0.03, bevelSegments: 2, curveSegments: 14,
  })
    .rotateY(-Math.PI / 2)
    .translate(WIDTH / 2 - bevel, 0, 0);
}

/** Ylöspäin kapeneva ohjaamo. */
function createCabinGeometry(bottom, top) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const level = position.getY(i) > 0 ? top : bottom;
    position.setXYZ(
      i,
      Math.sign(position.getX(i)) * level.halfWidth,
      level.y,
      position.getZ(i) > 0 ? level.rear : level.front,
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

function createWheel(side, materials) {
  const wheel = new THREE.Group();
  const add = (geometry, material, x = 0) => {
    const mesh = new THREE.Mesh(geometry.rotateZ(Math.PI / 2), material);
    mesh.position.x = x * side;
    mesh.castShadow = true;
    wheel.add(mesh);
  };
  add(new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.24, 28), materials.rubber);
  add(new THREE.CylinderGeometry(0.235, 0.235, 0.02, 24), materials.dark, 0.121);
  add(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12), materials.rim, 0.13);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.022, 8, 28).rotateY(Math.PI / 2), materials.rim);
  rim.position.x = 0.125 * side;
  wheel.add(rim);
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.44, 0.04), materials.rim);
    spoke.position.x = 0.135 * side;
    spoke.rotation.x = (i / 6) * Math.PI;
    wheel.add(spoke);
  }
  return wheel;
}

/** Auto, jonka keula osoittaa paikalliseen -z-suuntaan ja renkaat ovat tasolla y = 0. */
export function createCar() {
  const car = new THREE.Group();
  const materials = {
    paint: new THREE.MeshStandardMaterial({ color: 0x1638b8, roughness: 0.32, metalness: 0.25 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0a0e14, roughness: 0.12, metalness: 0.3 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.7 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.95 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xd6a82a, roughness: 0.35, metalness: 0.4 }),
    tail: new THREE.MeshBasicMaterial({ color: 0xff2a14 }),
    tailCore: new THREE.MeshBasicMaterial({ color: 0xffb08a }),
    head: new THREE.MeshBasicMaterial({ color: 0xf4f8ff }),
    plate: new THREE.MeshStandardMaterial({ color: 0xd5d8da, roughness: 0.6 }),
  };

  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    car.add(mesh);
    return mesh;
  };
  const box = (w, h, d, material, x, y, z) => add(new THREE.BoxGeometry(w, h, d), material, x, y, z);

  add(createBodyGeometry(), materials.paint);
  add(createCabinGeometry(
    { y: 0.88, halfWidth: 0.8, front: -0.85, rear: 1.45 },
    { y: 1.33, halfWidth: 0.6, front: -0.05, rear: 0.75 },
  ), materials.glass);
  add(createCabinGeometry(
    { y: 1.32, halfWidth: 0.625, front: -0.09, rear: 0.8 },
    { y: 1.37, halfWidth: 0.57, front: 0, rear: 0.7 },
  ), materials.paint);

  // Takaspoileri
  box(1.6, 0.04, 0.3, materials.paint, 0, 1.2, 2.02);
  for (const x of [-0.6, 0.6]) box(0.05, 0.26, 0.16, materials.paint, x, 1.07, 2.02);

  // Puskurit, diffuusori ja rekisterikilpi
  box(1.6, 0.16, 0.1, materials.dark, 0, 0.3, 2.23);
  box(1.3, 0.2, 0.08, materials.dark, 0, 0.38, -2.23);
  box(0.46, 0.13, 0.03, materials.plate, 0, 0.52, 2.27);

  for (const side of [-1, 1]) {
    // Pyöreät tuplatakavalot
    for (const [x, radius] of [[0.7, 0.115], [0.42, 0.095]]) {
      add(new THREE.CylinderGeometry(radius, radius, 0.04, 24).rotateX(Math.PI / 2), materials.tail, side * x, 0.73, 2.26);
      add(new THREE.CylinderGeometry(radius * 0.4, radius * 0.4, 0.05, 16).rotateX(Math.PI / 2), materials.tailCore, side * x, 0.73, 2.265);
    }
    // Pakoputki
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 14).rotateX(Math.PI / 2), materials.plate, side * 0.5, 0.27, 2.28);

    // Ajovalot
    box(0.42, 0.12, 0.05, materials.head, side * 0.62, 0.62, -2.25);

    for (const z of [-AXLE, AXLE]) {
      const wheel = createWheel(side, materials);
      wheel.position.set(side * (WIDTH / 2 - 0.1), WHEEL_RADIUS, z);
      car.add(wheel);
    }
  }

  // Molempien ajovalojen yhteinen valokeila
  const beam = new THREE.SpotLight(0xe8f0ff, 900, 70, 0.45, 0.7, 1.8);
  beam.position.set(0, 0.62, -2.35);
  beam.target.position.set(0, 0, -18);
  car.add(beam, beam.target);

  // Takavalojen punainen hehku asfalttiin
  const tailGlow = new THREE.PointLight(0xff2a14, 4, 7, 2);
  tailGlow.position.set(0, 0.6, 3.6);
  car.add(tailGlow);

  return car;
}
