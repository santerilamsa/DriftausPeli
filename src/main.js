import * as THREE from 'three';
import { FOG_COLOR, createSky, installHeightFog } from './atmosphere.js';
import { createBarriers } from './barriers.js';
import { createCar } from './car.js';
import { createChaseCamera } from './chaseCamera.js';
import { createControls } from './controls.js';
import { createDrivetrain, updateDrivetrain } from './drivetrain.js';
import { createForest } from './forest.js';
import { createLamps } from './lamps.js';
import { createResolutionControl } from './resolution.js';
import { RAIL_OFFSET, createGround, createRoad, createTrack } from './road.js';
import { createSkidMarks } from './skidMarks.js';
import { createSmoke } from './smoke.js';
import { createSound } from './sound.js';
import { createNoiseTexture } from './textures.js';
import { createVehicle, updateVehicle } from './vehicle.js';
import { MAX_REFLECTIONS, createWetSurfaces } from './wetSurface.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const adjustResolution = createResolutionControl(
  Math.min(window.devicePixelRatio, 1), (scale) => renderer.setPixelRatio(scale),
);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
installHeightFog(scene);
scene.add(new THREE.HemisphereLight(0x6f8fc0, 0x1a2015, 1.6));

const track = createTrack();
const lamps = createLamps(track);
const surfaces = createWetSurfaces(createNoiseTexture(), FOG_COLOR);
scene.add(createSky(), createGround(surfaces), createRoad(track, surfaces), createForest(track), lamps.object);

// Auto lähtee oikealta kaistalta tien suuntaan
const start = track.samples[0];
const createAtStart = () => createVehicle({
  x: start.position.x + start.right.x * 2.6,
  z: start.position.z + start.right.z * 2.6,
  heading: Math.atan2(-start.tangent.x, -start.tangent.z),
});
let vehicle = createAtStart();
const barriers = createBarriers(track.samples, RAIL_OFFSET);
const car = await createCar(renderer);
scene.add(car.object);

// Kuunvalo, joka piirtää auton varjon
const moon = new THREE.DirectionalLight(0x9db8e8, 0.7);
const moonOffset = new THREE.Vector3(12, 22, 8);
moon.target = car.object;
moon.castShadow = true;
moon.shadow.mapSize.set(1024, 1024);
Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 50 });
moon.shadow.normalBias = 0.03;
scene.add(moon);

const skidMarks = createSkidMarks();
const smoke = createSmoke(FOG_COLOR, lamps.brightnessAt);
scene.add(skidMarks.object, smoke.object);

const chase = createChaseCamera();
const { camera } = chase;
chase.snap(vehicle);

const sound = createSound();
let engine = createDrivetrain();

function restart() {
  vehicle = createAtStart();
  engine = createDrivetrain();
  barriers.reset();
  skidMarks.clear();
  smoke.clear();
  chase.snap(vehicle);
}
const controls = createControls({ onKey: sound.start, onReset: restart, onMute: sound.toggleMute });

function resize() {
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}
new ResizeObserver(resize).observe(document.documentElement);
resize();

let previous = performance.now();
renderer.setAnimationLoop((now) => {
  // Pitkä tauko (esim. toinen välilehti) ei saa heittää autoa eteenpäin.
  const elapsed = Math.max(now - previous, 0) / 1000;
  const dt = Math.min(elapsed, 0.1);
  previous = now;
  adjustResolution(elapsed);

  if (dt > 0) {
    const input = controls.read();
    updateVehicle(vehicle, input, dt, barriers);
    updateDrivetrain(engine, vehicle, input, dt);
    sound.update(vehicle, engine, dt);
  }
  car.applyVehicle(vehicle);
  moon.position.copy(car.object.position).add(moonOffset);
  lamps.update(vehicle);
  const tailLights = car.tailLights();
  surfaces.setLights([...tailLights, ...lamps.reflections(vehicle, MAX_REFLECTIONS - tailLights.length)]);
  skidMarks.update(vehicle);
  smoke.update(vehicle, dt);
  chase.update(vehicle, dt);
  renderer.render(scene, camera);
});
