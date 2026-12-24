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
const SHADOW_MATERIALS = new Set(['paint', 'glass', 'rubber']);
const HEAD_GLOW = 0.8;

function toEnvironment(renderer, studio, blur) {
  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(studio, blur);
  generator.dispose();
  return texture;
}

/** Pilvinen taivas, metsän reuna ja märkä maa: päivällä valo tulee joka puolelta. */
function createDayReflections(renderer) {
  const dome = new THREE.SphereGeometry(20, 24, 16);
  const position = dome.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const [ground, wood, sky] = [new THREE.Color(0.05, 0.05, 0.047), new THREE.Color(0.09, 0.1, 0.085), new THREE.Color(0.36, 0.4, 0.43)];
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const up = position.getY(i) / 20;
    color.lerpColors(ground, wood, THREE.MathUtils.smoothstep(up, -0.2, 0)).lerp(sky, THREE.MathUtils.smoothstep(up, 0.15, 0.5)).toArray(colors, i * 3);
  }
  dome.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const studio = new THREE.Scene();
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  studio.add(new THREE.Mesh(dome, material));
  const texture = toEnvironment(renderer, studio, 0);
  dome.dispose();
  material.dispose();
  return texture;
}

/** Pieni valostudio, josta maalipinta, lasit ja vanteet saavat yöllä heijastuksensa. */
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

  return toEnvironment(renderer, studio, 0.02);
}

/** Tekstuuri, jonka draw piirtää. */
export function createGradient(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  return new THREE.CanvasTexture(canvas);
}

/** Kirkkaasta keskustasta häipyvä hehku. */
const createGlowMap = () => createGradient(128, 128, (context) => {
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  [[0, 0.75], [0.12, 0.42], [0.35, 0.12], [0.7, 0.025], [1, 0]].forEach(([at, alpha]) =>
    gradient.addColorStop(at, `rgba(255,255,255,${alpha})`));
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
});

/** Ajovalojen hehku umpioiden kohdalla. Edestä katsottuna se on kirkkain. */
function createHeadGlow(material, model) {
  const box = new THREE.Box3();
  model.traverse((object) => {
    if (object.isMesh && object.material.name === 'head') box.expandByObject(object);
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

/** Materiaalin kopio samalla varjostimella. clone jättää varjostimen muutokset pois. */
function copyMaterial(material) {
  const copy = material.clone();
  copy.onBeforeCompile = material.onBeforeCompile;
  copy.customProgramCacheKey = material.customProgramCacheKey;
  return copy;
}

/**
 * Automallit. Jokainen malli ladataan kerran, ja kaikki autot käyttävät samoja geometrioita ja materiaaleja.
 * prepare lisää materiaaleihin kentän valot.
 */
export function createCarModels(renderer, noise, surroundings, prepare) {
  const loader = new GLTFLoader();
  let nightMap = createReflections(renderer);
  let dayMap = null; // tehdään vasta, kun päivää ajetaan
  let envMap = nightMap;
  const mirrors = new Set(); // materiaalit, joiden ympäristö vaihtuu vuorokaudenajan mukana
  // Päivällä yleisvalo valaisee maalin jo valmiiksi, joten ympäristön osuus on pienempi.
  const shineOf = ({ name, userData }) => userData.shine * (envMap !== nightMap && MIRRORS[name] ? 0.2 : 1);
  const glowMap = createGlowMap();
  const headGlow = new THREE.SpriteMaterial({
    map: glowMap, color: 0xdfeaff, opacity: HEAD_GLOW, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const loaded = new Map();

  async function load(id) {
    const { scene: model } = await loader.loadAsync(modelUrl(id));
    model.traverse((object) => {
      if (!object.isMesh) return;
      const { material } = object;
      material.envMap = envMap;
      mirrors.add(material);
      if (material.name === 'paint') {
        material.roughness = 0.15;
      }
      material.userData.shine ??= material.name === 'paint' ? 1 : material.envMapIntensity;
      material.envMapIntensity = shineOf(material);
      if (material.name === 'tail') material.emissive.setRGB(1, 0, 0.004); // kirkas punainen haalistuisi sävytyksessä oranssiksi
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
    model.getObjectByName('Body').add(...createHeadGlow(headGlow, model));
    return model;
  }

  /** Ladattu malli, jota ei saa muuttaa: autot tehdään siitä clone-kutsulla. Epäonnistunut lataus yritetään ensi kerralla uudelleen. */
  function get(id) {
    if (!loaded.has(id)) {
      loaded.set(id, load(id).catch((error) => {
        loaded.delete(id);
        throw error;
      }));
    }
    return loaded.get(id);
  }

  function useMap(map) {
    envMap = map;
    for (const material of mirrors) {
      material.envMap = envMap;
      material.envMapIntensity = shineOf(material);
    }
  }

  return {
    glowMap,
    prepare,
    get,

    /** Uusi auto. Vain takavalojen materiaali on sen oma, koska jarruvalot syttyvät jokaisessa autossa erikseen. */
    async create(id) {
      const model = (await get(id)).clone();
      let tail = null;
      model.traverse((object) => {
        if (object.material?.name !== 'tail') return;
        tail ??= copyMaterial(object.material);
        object.material = tail;
      });
      mirrors.add(tail);
      tail.envMap = envMap;
      return { model, tail };
    },

    /** Päivällä maali ja lasit peilaavat pilvistä taivasta, ja ajovalot näkyvät vain himmeinä. */
    setDaylight(on) {
      if (on) dayMap ??= createDayReflections(renderer);
      useMap(on ? dayMap : nightMap);
      headGlow.opacity = on ? 0.3 : HEAD_GLOW;
    },

    /** Näytönohjaimella piirretyt heijastukset katoavat, kun yhteys siihen katkeaa. */
    restore() {
      const day = envMap !== nightMap;
      nightMap = createReflections(renderer);
      if (dayMap) dayMap = createDayReflections(renderer);
      useMap(day ? dayMap : nightMap);
    },
  };
}
