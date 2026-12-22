import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_URL = `${import.meta.env.BASE_URL}models/car.glb`;
const FRONT = -2.3;
const ROAD_LEVEL = 0.05;
const SHADOW_MATERIALS = new Set(['paint', 'glass', 'rubber']);
const FRONT_PARTS = ['WheelFL', 'WheelFR', 'CaliperFL', 'CaliperFR'];
const WHEELS = ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR'];
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);

/** Pieni valostudio, josta maalipinta, lasit ja vanteet saavat heijastuksensa. */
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

/**
 * Lataa auton. Keula osoittaa paikalliseen -z-suuntaan ja renkaat ovat tasolla y = 0.
 * Malli tehdään skriptillä tools/blender/car.py.
 */
export async function createCar(renderer) {
  const { scene: model } = await new GLTFLoader().loadAsync(MODEL_URL);
  const envMap = createReflections(renderer);
  model.traverse((object) => {
    if (!object.isMesh) return;
    const { material } = object;
    material.envMap = envMap;
    // Vain isot pinnat heittävät varjon: pikkuosat eivät näy varjossa mutta hidastaisivat piirtoa.
    object.castShadow = SHADOW_MATERIALS.has(material.name);
    if (material.transparent) material.depthWrite = false;
  });

  const car = new THREE.Group();
  car.add(model);

  // Molempien ajovalojen yhteinen valokeila
  const beam = new THREE.SpotLight(0xe8f0ff, 900, 70, 0.45, 0.7, 1.8);
  beam.position.set(0, 0.62, FRONT - 0.1);
  beam.target.position.set(0, 0, -18);
  car.add(beam, beam.target);

  const frontSpin = new THREE.Quaternion();
  const rearSpin = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const body = model.getObjectByName('Body');
  const parts = [...new Set([...WHEELS, ...FRONT_PARTS])].map((name) => {
    const object = model.getObjectByName(name);
    return {
      object,
      rest: object.quaternion.clone(),
      spin: WHEELS.includes(name) ? (name.startsWith('WheelF') ? frontSpin : rearSpin) : null,
      steers: FRONT_PARTS.includes(name),
    };
  });

  /** Siirtää mallin ajomallin asentoon: sijainti, pyörät ja korin kallistelu. */
  function applyVehicle(vehicle) {
    car.position.set(vehicle.x, ROAD_LEVEL, vehicle.z);
    car.rotation.y = vehicle.heading;
    body.rotation.x = THREE.MathUtils.clamp(vehicle.acceleration * 0.0022, -0.03, 0.03);
    body.rotation.z = THREE.MathUtils.clamp(-vehicle.lateral * 0.0035, -0.04, 0.04);

    frontSpin.setFromAxisAngle(AXIS_X, vehicle.frontSpin);
    rearSpin.setFromAxisAngle(AXIS_X, vehicle.rearSpin);
    turn.setFromAxisAngle(AXIS_Y, vehicle.steer);
    for (const { object, rest, spin, steers } of parts) {
      object.quaternion.identity();
      if (steers) object.quaternion.multiply(turn);
      if (spin) object.quaternion.multiply(spin);
      object.quaternion.multiply(rest);
    }
  }

  /** Takavalot maailman koordinaateissa märän tien heijastuksia varten. */
  const tailColor = new THREE.Color(0xff1a0c).multiplyScalar(9);
  function tailLights() {
    car.updateMatrixWorld();
    return [-0.5, 0.5].map((x) => ({ position: car.localToWorld(new THREE.Vector3(x, 0.73, 2.35)), color: tailColor }));
  }

  return { object: car, applyVehicle, tailLights };
}
