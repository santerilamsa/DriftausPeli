import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const modelUrl = (id) => `${import.meta.env.BASE_URL}models/${id}.glb`;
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

/** Etsii mallista korin ja kääntyvät osat. */
function readParts(model, frontSpin, rearSpin) {
  const wheels = [...new Set([...WHEELS, ...FRONT_PARTS])].map((name) => {
    const object = model.getObjectByName(name);
    return {
      object,
      rest: object.quaternion.clone(),
      spin: WHEELS.includes(name) ? (name.startsWith('WheelF') ? frontSpin : rearSpin) : null,
      steers: FRONT_PARTS.includes(name),
    };
  });
  return { model, body: model.getObjectByName('Body'), wheels };
}

/**
 * Pelaajan auto. Keula osoittaa paikalliseen -z-suuntaan ja renkaat ovat tasolla y = 0.
 * Malli vaihdetaan show-kutsulla, ja jo ladatut mallit pysyvät muistissa.
 */
export function createCar(renderer) {
  const loader = new GLTFLoader();
  const envMap = createReflections(renderer);
  const frontSpin = new THREE.Quaternion();
  const rearSpin = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const loaded = new Map();
  let wanted = null;
  let parts = null;

  async function load(id) {
    const { scene: model } = await loader.loadAsync(modelUrl(id));
    model.traverse((object) => {
      if (!object.isMesh) return;
      const { material } = object;
      material.envMap = envMap;
      // Vain isot pinnat heittävät varjon: pikkuosat eivät näy varjossa mutta hidastaisivat piirtoa.
      object.castShadow = SHADOW_MATERIALS.has(material.name);
      if (material.transparent) material.depthWrite = false;
    });
    return readParts(model, frontSpin, rearSpin);
  }

  const car = new THREE.Group();

  // Molempien ajovalojen yhteinen valokeila
  const beam = new THREE.SpotLight(0xe8f0ff, 900, 70, 0.45, 0.7, 1.8);
  beam.position.set(0, 0.62, FRONT - 0.1);
  beam.target.position.set(0, 0, -18);
  car.add(beam, beam.target);

  /** Vaihtaa näkyvän auton. Vanha malli näkyy, kunnes uusi on ladattu. */
  async function show(id) {
    wanted = id;
    if (!loaded.has(id)) loaded.set(id, load(id));
    let next;
    try {
      next = await loaded.get(id);
    } catch (error) {
      loaded.delete(id); // seuraava valinta yrittää uudelleen
      throw error;
    }
    if (wanted !== id) return; // pelaaja ehti valita toisen
    if (parts) car.remove(parts.model);
    parts = next;
    car.add(parts.model);
  }

  /** Siirtää mallin ajomallin asentoon: sijainti, pyörät ja korin kallistelu. */
  function applyVehicle(vehicle) {
    car.position.set(vehicle.x, ROAD_LEVEL, vehicle.z);
    car.rotation.y = vehicle.heading;
    if (!parts) return;
    const { body, wheels } = parts;
    body.rotation.x = THREE.MathUtils.clamp(vehicle.acceleration * 0.0022, -0.03, 0.03);
    body.rotation.z = THREE.MathUtils.clamp(-vehicle.lateral * 0.0035, -0.04, 0.04);

    frontSpin.setFromAxisAngle(AXIS_X, vehicle.frontSpin);
    rearSpin.setFromAxisAngle(AXIS_X, vehicle.rearSpin);
    turn.setFromAxisAngle(AXIS_Y, vehicle.steer);
    for (const { object, rest, spin, steers } of wheels) {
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

  return { object: car, show, applyVehicle, tailLights };
}
