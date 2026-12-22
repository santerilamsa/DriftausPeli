import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_URL = `${import.meta.env.BASE_URL}models/car.glb`;
const FRONT = -2.3;
const SHADOW_MATERIALS = new Set(['paint', 'glass', 'rubber']);
const WHEELS = ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR'];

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
  car.userData.wheels = WHEELS.map((name) => model.getObjectByName(name));

  // Molempien ajovalojen yhteinen valokeila
  const beam = new THREE.SpotLight(0xe8f0ff, 900, 70, 0.45, 0.7, 1.8);
  beam.position.set(0, 0.62, FRONT - 0.1);
  beam.target.position.set(0, 0, -18);
  car.add(beam, beam.target);

  // Takavalojen punainen hehku asfalttiin
  const tailGlow = new THREE.SpotLight(0xff1a0c, 5, 5, 1.1, 1, 2);
  tailGlow.position.set(0, 0.9, 2.7);
  tailGlow.target.position.set(0, 0, 3.4);
  car.add(tailGlow, tailGlow.target);

  return car;
}
