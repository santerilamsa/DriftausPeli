import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const modelUrl = (id) => `${import.meta.env.BASE_URL}models/${id}.glb`;
const DIRTY_MATERIALS = new Set(['paint', 'stripe', 'trim', 'plate', 'steel']);
// Ympäristön heijastus: suoraan edestä katsottuna ja kirkkaus
const MIRRORS = {
  paint: { facing: 0.2, gloss: 1 },
  stripe: { facing: 0.12, gloss: 0.9 },
  glass: { facing: 0.12, gloss: 1, clear: true },
  tailDark: { facing: 0.08, gloss: 0.8 },
};
// Korin kallistus radiaaneina jokaista kiihtyvyyden m/s² kohti
const PITCH = 0.003;
const ROLL = 0.0065;
const MAX_LEAN = 0.055;
const FRONT = -2.3;
const ROAD_LEVEL = 0.05;
const BEAM = 900; // ajovalojen kirkkaus
const SHADOW_MATERIALS = new Set(['paint', 'glass', 'rubber']);
const FRONT_PARTS = ['WheelFL', 'WheelFR', 'CaliperFL', 'CaliperFR'];
const WHEELS = ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR'];
const TAIL_LIGHTS = [-0.5, 0.5].map((x) => new THREE.Vector3(x, 0.73, 2.33));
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

function createGradient(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  return new THREE.CanvasTexture(canvas);
}

/** Pehmeä varjo auton alla: se sitoo auton tiehen myös katuvalojen välissä. */
function createContactShadow() {
  const map = createGradient(64, 128, (context) => {
    context.filter = 'blur(5px)';
    context.fillRect(16, 16, 32, 96);
  });
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 5.9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map, color: 0x000000, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  shadow.position.y = 0.026;
  shadow.renderOrder = 1;
  return shadow;
}

/** Kirkkaasta keskustasta häipyvä hehku. */
const createGlowMap = () => createGradient(128, 128, (context) => {
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  [[0, 0.75], [0.12, 0.42], [0.35, 0.12], [0.7, 0.025], [1, 0]].forEach(([at, alpha]) =>
    gradient.addColorStop(at, `rgba(255,255,255,${alpha})`));
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
});

/** Takavalojen hehku kameran linssissä. */
function createTailGlow(map) {
  const material = new THREE.SpriteMaterial({
    map, color: 0xff2a14, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const glow = new THREE.Group();
  for (const place of TAIL_LIGHTS) {
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(place);
    sprite.position.z += 0.06;
    glow.add(sprite);
  }
  return {
    object: glow,
    set(strength) {
      material.opacity = 0.55 * strength;
      glow.children.forEach((sprite) => sprite.scale.setScalar(1.1 + 0.5 * strength));
    },
  };
}

/** Ajovalojen hehku umpioiden kohdalla. Edestä katsottuna se on kirkkain. */
function createHeadGlow(map, model) {
  const box = new THREE.Box3();
  model.traverse((object) => {
    if (object.isMesh && object.material.name === 'head') box.expandByObject(object);
  });
  const material = new THREE.SpriteMaterial({
    map, color: 0xdfeaff, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  return [-1, 1].map((side) => {
    const sprite = new THREE.Sprite(material);
    sprite.position.set(side * (box.max.x - 0.13), (box.min.y + box.max.y) / 2, box.min.z - 0.2); // kaltevan keulan edessä
    sprite.scale.setScalar(1.5);
    return sprite;
  });
}

/** Ajossa tarttunut lika: helmoissa, pyörien takana ja perässä. Lika peittää myös kiillon. */
function addDirt(material, noise) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.dirtNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBody;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vBody;
        uniform sampler2D dirtNoise;
        float spray(float axle) {
          float behind = vBody.z - axle;
          return smoothstep(0.34, 0.40, behind) * (1.0 - smoothstep(0.42, 0.95, behind));
        }
      `)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 across = vec2(vBody.z + vBody.x * 0.7, vBody.y);
        float clumps = texture2D(dirtNoise, across * 0.35).g;
        float specks = texture2D(dirtNoise, across * vec2(1.7, 1.1)).r;
        float dirt = 0.75 * (1.0 - smoothstep(0.16, 0.52, vBody.y))
          + 1.0 * (spray(-1.35) + spray(1.35)) * (1.0 - smoothstep(0.28, 0.78, vBody.y))
          + 0.6 * smoothstep(2.05, 2.27, vBody.z) * (1.0 - smoothstep(0.3, 0.85, vBody.y));
        dirt = clamp(dirt * (0.1 + 1.1 * clumps + 0.9 * specks) + 0.10 * (clumps - 0.35), 0.0, 0.88);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.052, 0.045, 0.036) * (0.7 + 0.6 * specks), dirt);
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, dirt);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - dirt;');
  };
  material.customProgramCacheKey = () => 'dirt';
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
  let tail = null;
  model.traverse(({ material }) => {
    if (material?.name !== 'tail') return;
    tail = material;
    tail.emissive.setRGB(1, 0, 0.004); // kirkas punainen haalistuisi sävytyksessä oranssiksi
  });
  return { model, body: model.getObjectByName('Body'), wheels, tail, tailIntensity: tail.emissiveIntensity * 0.55 };
}

/**
 * Pelaajan auto. Keula osoittaa paikalliseen -z-suuntaan ja renkaat ovat tasolla y = 0.
 * Malli vaihdetaan show-kutsulla, ja jo ladatut mallit pysyvät muistissa.
 */
export function createCar(renderer, noise, surroundings, prepare) {
  const loader = new GLTFLoader();
  const envMap = createReflections(renderer);
  const glowMap = createGlowMap();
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
      if (material.name === 'paint') {
        material.roughness = 0.15;
        material.envMapIntensity = 1;
      }
      if (DIRTY_MATERIALS.has(material.name) && !material.userData.dirty) {
        material.userData.dirty = true;
        addDirt(material, noise);
      }
      if (MIRRORS[material.name] && !material.userData.mirror) {
        material.userData.mirror = true;
        surroundings.apply(material, { ...MIRRORS[material.name], dirty: DIRTY_MATERIALS.has(material.name) });
      }
      // Vain isot pinnat heittävät varjon: pikkuosat eivät näy varjossa mutta hidastaisivat piirtoa.
      object.castShadow = SHADOW_MATERIALS.has(material.name);
      if (material.transparent) {
        material.depthWrite = false;
        material.side = THREE.FrontSide; // taaempi lasi jää piirtämättä
      }
    });
    prepare(model);
    model.getObjectByName('Body').add(...createHeadGlow(glowMap, model));
    return readParts(model, frontSpin, rearSpin);
  }

  const car = new THREE.Group();
  car.rotation.order = 'YXZ'; // ensin suunta, sitten tien kaltevuus

  // Molempien ajovalojen yhteinen valokeila
  const beam = new THREE.SpotLight(0xe8f0ff, BEAM, 70, 0.45, 0.7, 1.8);
  beam.position.set(0, 0.62, FRONT - 0.1);
  beam.target.position.set(0, 0, -18);
  const tailGlow = createTailGlow(glowMap);
  const shadow = createContactShadow();
  car.add(beam, beam.target, shadow, tailGlow.object);
  let brakeLight = 0;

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
  function applyVehicle(vehicle, braking = false) {
    car.position.set(vehicle.x, vehicle.y + ROAD_LEVEL, vehicle.z);
    car.rotation.set(Math.atan(vehicle.climb), vehicle.heading, -Math.atan(vehicle.bank));
    if (!parts) return;
    const { body, wheels, tail, tailIntensity } = parts;
    brakeLight += ((braking ? 1 : 0) - brakeLight) * 0.35;
    tail.emissiveIntensity = tailIntensity * (1 + 1.6 * brakeLight);
    tailGlow.set(1 + 0.8 * brakeLight);
    const { lean } = vehicle.handling;
    body.rotation.x = THREE.MathUtils.clamp(vehicle.pitch * PITCH * lean, -MAX_LEAN, MAX_LEAN);
    body.rotation.z = THREE.MathUtils.clamp(-vehicle.roll * ROLL * lean, -MAX_LEAN, MAX_LEAN);
    tailGlow.object.rotation.copy(body.rotation);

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
  function tailLights() {
    car.updateMatrixWorld();
    const color = new THREE.Color(0xff1a0c).multiplyScalar(9 + 9 * brakeLight);
    return TAIL_LIGHTS.map((place) => ({ position: car.localToWorld(place.clone()), color }));
  }

  /** Piilottaa auton ympäristökuvien ajaksi. Valo jää paikalleen sammutettuna, jotta varjostimia ei käännetä uudelleen. */
  function setVisible(visible) {
    beam.intensity = visible ? BEAM : 0;
    for (const part of [parts?.model, shadow, tailGlow.object]) if (part) part.visible = visible;
  }

  return { object: car, setVisible, show, applyVehicle, tailLights };
}
