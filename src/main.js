import * as THREE from 'three';
import { createTrack, createRoad } from './road.js';
import { createForest, createGround, createLamps } from './scenery.js';
import { createCar } from './car.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070c14);
scene.fog = new THREE.FogExp2(0x070c14, 0.009);
scene.add(new THREE.HemisphereLight(0x6f8fc0, 0x1a2015, 1.6));

const track = createTrack();
scene.add(createGround(), createRoad(track), createForest(track), createLamps(track));

// Auto lähtöpaikalle oikealle kaistalle, keula tien suuntaan
const start = track.samples[0];
const car = await createCar(renderer);
car.position.copy(start.position).addScaledVector(start.right, 2.6);
car.position.y = 0.05;
car.rotation.y = Math.atan2(-start.tangent.x, -start.tangent.z);
scene.add(car);

// Kuunvalo, joka piirtää auton varjon
const moon = new THREE.DirectionalLight(0x9db8e8, 0.7);
moon.position.copy(car.position).add(new THREE.Vector3(12, 22, 8));
moon.target = car;
moon.castShadow = true;
moon.shadow.mapSize.set(1024, 1024);
Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 50 });
moon.shadow.normalBias = 0.03;
scene.add(moon);

// Kamera auton takana
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
car.updateMatrixWorld();
camera.position.copy(car.localToWorld(new THREE.Vector3(-1.3, 2, 6.2)));
camera.lookAt(car.localToWorld(new THREE.Vector3(-0.3, 0.9, -5)));

function resize() {
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}
new ResizeObserver(resize).observe(document.documentElement);
resize();

renderer.setAnimationLoop(() => renderer.render(scene, camera));
