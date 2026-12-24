import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';
import { createSmokeTexture } from './smokeTexture.js';
import { velocityOf, wheelPositions } from './vehicle.js';

const MAX_PUFFS = 96;
/** Renkaiden savu. Kenttä voi vaihtaa arvoja (theme.snowCloud). Kahden luvun arvoissa toinen on satunnainen lisä. */
const SMOKE = {
  most: 64, // pilviä yhtä aikaa
  rate: 14, // pilveä sekunnissa yhtä luisuvaa rengasta kohti
  life: [1.8, 1.2],
  size: [1.0, 0.4],
  growth: [2.7, 1.2],
  rise: [0.25, 0.45],
  appear: 0.05, // osuus eliniästä, jonka aikana pilvi tihenee täyteen
  fade: 1.1,
  powder: 0, // kuinka paljon irtolunta renkaat nostavat ilman luisuakin
  dense: 1, // pilven tiheys
  carried: 0.3, // osuus auton nopeudesta, jonka pilvi saa mukaansa
  tinted: false, // onko pilvi pientareen pölyn värinen
  tone: 0xffffff, // savun sävy yleisvalossa
  verge: false, // onko pientareella luisuvan renkaan savu pölyn väristä
  near: [1.8, 4.2], // tällä matkalla kamerasta pilvi häivytetään (m)
};
const DUST_RATE = 11; // pientareen soralta pölähtäviä pilviä sekunnissa yhtä rengasta kohti
const PLOUGH_RATE = 17; // lumivallista pöllähtäviä pilviä sekunnissa
const OPACITY = 0.85;
const WIND = { x: 0.35, z: -0.2 };

const vertexShader = /* glsl */ `
  attribute vec3 center;
  attribute vec4 look; // koko, alfa, kierto, hajoaminen
  attribute float cloud; // kuva 0…3, pölyssä lisäksi 4
  attribute float ground; // tien pinnan korkeus savun kohdalla
  uniform sampler2D lampMap;
  uniform vec3 lampArea;
  uniform vec3 lampColor;
  uniform float lampHeight;
  uniform bool lampLevels;
  uniform vec3 ambientColor;
  uniform vec3 tailPosition[2];
  uniform vec3 tailColor;
  uniform float haze;
  uniform vec3 dustColor;
  uniform vec2 nearFade;
  uniform vec3 sunDirection;
  uniform vec3 sunGlow;
  varying vec3 vSun;
  varying vec2 vUv;
  varying vec2 vTurn;
  varying float vAlpha;
  varying float vErosion;
  varying float vFog;
  varying float vHeight;
  varying vec3 vBase;
  varying vec3 vLamp;
  varying vec3 vLampDirection;
  ${FOG_AMOUNT}
  void main() {
    vec4 view = viewMatrix * vec4(center, 1.0);
    float c = cos(look.z), s = sin(look.z);
    vec2 corner = mat2(c, s, -s, c) * position.xy * look.x;
    // Aivan kameran edessä oleva savu häivytetään, ettei se peitä näkymää.
    vAlpha = look.y * smoothstep(nearFade.x, nearFade.y, -view.z);
    if (vAlpha < 0.006) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // näkymätön pilvi ei maksa kuvapisteitä
      return;
    }
    view.xy += corner;
    vFog = fogAmount(-view.z * haze, center.y + corner.y);
    vHeight = center.y + corner.y - ground;
    vErosion = look.w;
    vTurn = vec2(c, s);
    vUv = (position.xy + 0.5 + vec2(mod(cloud, 2.0), floor(mod(cloud, 4.0) * 0.5))) * 0.5;

    // Lähin katuvalo. Savu loistaa kirkkaimmin, kun valo tulee sen läpi kohti kameraa.
    vec3 nearest = texture2D(lampMap, (center.xz - lampArea.xy) * lampArea.z).rgb;
    vec2 across = nearest.rg - center.xz;
    vec3 toLamp = vec3(across.x, (lampLevels ? nearest.b : lampHeight) - center.y, across.y);
    float d2 = dot(toLamp, toLamp);
    vec3 direction = toLamp * inversesqrt(d2);
    float through = max(dot(direction, normalize(center - cameraPosition)), 0.0);
    vLamp = lampColor * (62.0 * smoothstep(0.15, 0.9, direction.y) * (0.7 + 1.3 * through * through) / (d2 + 12.0));
    vLampDirection = (viewMatrix * vec4(direction, 0.0)).xyz;

    vec3 tail = vec3(0.0);
    for (int i = 0; i < 2; i++) {
      vec3 away = tailPosition[i] - center;
      tail += tailColor / (1.0 + 3.0 * dot(away, away));
    }
    vBase = ambientColor + tail;
    if (cloud > 3.5) {
      vBase *= dustColor;
      vLamp *= dustColor;
    }
    // Matala aurinko hehkuu pölyn läpi, kun katsotaan sitä kohti.
    vSun = sunGlow * (0.3 + 1.9 * pow(max(dot(normalize(center - cameraPosition), sunDirection), 0.0), 5.0));
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 fogColor;
  varying vec2 vUv;
  varying vec2 vTurn;
  varying float vAlpha;
  varying float vErosion;
  varying float vFog;
  varying float vHeight;
  varying vec3 vBase;
  varying vec3 vLamp;
  varying vec3 vLampDirection;
  varying vec3 vSun;
  void main() {
    vec4 puff = texture2D(map, vUv);
    // Vanha savu repeilee pyörteiden kohdalta eikä vain haalistu.
    float density = puff.a * smoothstep(vErosion - 0.35, vErosion + 0.3, puff.b * 0.75 + puff.a * 0.45);
    // Maan rajassa savu ohenee pehmeästi, joten tie ei leikkaa pilveä suoralla viivalla.
    float alpha = density * vAlpha * smoothstep(-0.05, 0.55, vHeight);
    if (alpha < 0.004) discard;
    vec2 tilt = puff.rg * 2.0 - 1.0;
    vec3 normal = vec3(mat2(vTurn.x, vTurn.y, -vTurn.y, vTurn.x) * tilt, sqrt(max(1.0 - dot(tilt, tilt), 0.0)));
    float lit = 0.5 + 0.5 * dot(normal, vLampDirection);
    float depth = 0.55 + 0.6 * puff.b; // pyörteiden välit ovat varjossa
    vec3 color = (vBase * (0.75 + 0.35 * normal.y) + vLamp * lit * lit + vSun * (1.25 - 0.7 * density)) * depth;
    gl_FragColor = vec4(mix(color, fogColor, vFog), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Luisuvien takarenkaiden savu yhtenä piirtokutsuna.
 * lampUniforms on katuvalojen valokartta, josta savu saa valonsa. share on pilvien määrä pelaajan omaan savuun verrattuna.
 */
export function createSmoke(lampUniforms, share = 1) {
  // Kahdeksankulmio jättää pilven tyhjät kulmat piirtämättä.
  const quad = new THREE.CircleGeometry(0.52, 8);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position);
  const attribute = (name, size) => {
    const buffer = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * size), size);
    geometry.setAttribute(name, buffer.setUsage(THREE.DynamicDrawUsage));
    return buffer;
  };
  const center = attribute('center', 3);
  const look = attribute('look', 4);
  const cloud = attribute('cloud', 1);
  const ground = attribute('ground', 1);
  geometry.instanceCount = 0;

  const uniforms = {
    map: { value: createSmokeTexture() },
    fogColor: { value: new THREE.Color() },
    haze: { value: 1 },
    ambientColor: { value: new THREE.Color() },
    tailPosition: { value: [new THREE.Vector3(), new THREE.Vector3()] },
    tailColor: { value: new THREE.Color() },
    dustColor: { value: new THREE.Color() },
    nearFade: { value: new THREE.Vector2() },
    sunDirection: { value: new THREE.Vector3(0, 1, 0) },
    sunGlow: { value: new THREE.Color(0, 0, 0) },
    ...lampUniforms,
  };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  let puffs = [];
  let pending = 0;
  let previousRear = null;
  let style = SMOKE; // korvautuu kentän arvoilla (setTheme)
  let ploughed = 0;
  let dusty = false;
  let dust = 0;
  const sunlight = new THREE.Color(0, 0, 0);
  const spread = (amount) => (Math.random() - 0.5) * 2 * amount;

  const vary = ([least, more]) => least + Math.random() * more;

  function spawn(x, y, z, velocity, strength, lift = 0, kind = 0) {
    if (puffs.length >= style.most) puffs.splice(puffs.reduce((oldest, puff, i) => (puff.age > puffs[oldest].age ? i : oldest), 0), 1);
    puffs.push({
      x: x + spread(0.12),
      y,
      z: z + spread(0.12),
      vx: velocity.x * style.carried + spread(0.9),
      vz: velocity.z * style.carried + spread(0.9),
      rise: vary(style.rise) + lift,
      lift: 0,
      age: 0,
      life: vary(style.life),
      size: vary(style.size),
      growth: vary(style.growth),
      angle: Math.random() * Math.PI * 2,
      spin: spread(0.55),
      cloud: Math.floor(Math.random() * 4) + (style.tinted ? 4 : kind),
      strength: style.dense === 1 ? strength : Math.min(strength * style.dense, 1),
      distance: 0,
    });
  }

  return {
    object: mesh,
    /** Kentän sumun väri ja määrä sekä yleisvalo. shade tummentaa savua, jotta se erottuu lumesta. cloud vaihtaa savun lumipilveksi (SMOKE), ja dust on pientareen pölyn väri. sun on matala aurinko, joka hehkuu pölyssä. */
    setTheme(fog, light, haze, shade = 1, cloud = null, dustColor = null, sun = null) {
      dusty = dustColor !== null;
      if (dusty) uniforms.dustColor.value.set(dustColor).multiplyScalar(1.6);
      style = { ...SMOKE, ...cloud };
      if (share < 1) style = { ...style, most: Math.ceil(style.most * share), rate: style.rate * share };
      uniforms.nearFade.value.set(...style.near);
      sunlight.setRGB(0, 0, 0);
      if (sun && style.tinted) {
        uniforms.sunDirection.value.set(...sun.from).normalize();
        sunlight.set(sun.color).multiply(uniforms.dustColor.value).multiplyScalar(sun.light * 0.085);
      }
      uniforms.haze.value = haze;
      uniforms.fogColor.value.set(fog);
      uniforms.ambientColor.value.set(light.sky).multiplyScalar(light.intensity * 0.75 * shade);
      if (style.tone !== SMOKE.tone) uniforms.ambientColor.value.multiply(new THREE.Color(style.tone));
    },
    clear() {
      puffs = [];
      pending = ploughed = dust = 0;
      previousRear = null;
      geometry.instanceCount = 0;
    },
    /** tailLights: takavalojen paikat ja väri, jotka punaavat lähimmän savun. roughAt kertoo, onko rengas pientareella, ja shade on varjo auton kohdalla (0…1). */
    update(vehicle, dt, camera, tailLights, roughAt = () => 0, shade = 0) {
      uniforms.sunGlow.value.copy(sunlight).multiplyScalar(1 - 0.85 * shade);
      const loose = style.powder * Math.min(Math.max((Math.abs(vehicle.speed) - 4) / 18, 0), 1);
      const slide = Math.max(vehicle.rearSlide, loose);
      const rear = wheelPositions(vehicle).filter((wheel) => !wheel.front);
      if (dt > 0 && (slide > 0.15 || loose > 0)) {
        pending += style.rate * slide * dt;
        const velocity = velocityOf(vehicle);
        const count = Math.floor(pending);
        pending -= count;
        for (let i = 0; i < count; i++) {
          // Pilvet jaetaan kuljetulle matkalle, jotta vana pysyy yhtenäisenä kovassa vauhdissa.
          const t = (i + Math.random()) / count;
          rear.forEach(({ x, y, z }, wheel) => {
            const from = previousRear?.[wheel] ?? { x, y, z };
            spawn(from.x + (x - from.x) * t, from.y + (y - from.y) * t, from.z + (z - from.z) * t, velocity, slide, 0, style.verge && roughAt({ x, z }) > 0.05 ? 4 : 0);
          });
        }
      }
      const speed = Math.hypot(vehicle.speed, vehicle.sideSpeed);
      if (dusty && !style.tinted && dt > 0 && speed > 5) {
        const loose = rear.map((wheel) => Math.min(roughAt(wheel) * 4, 1));
        dust += DUST_RATE * Math.max(...loose) * Math.min(speed / 16, 1) * (0.6 + 0.6 * vehicle.rearSlide) * dt;
        for (; dust >= 1; dust--) {
          rear.forEach(({ x, y, z }, wheel) => {
            if (loose[wheel] > 0) spawn(x, y, z, velocityOf(vehicle), 0.5 * loose[wheel] * Math.min(speed / 14, 1), 0.25, 4);
          });
        }
      }
      previousRear = rear;
      if (dt > 0 && vehicle.plough) {
        // Valliin osuva auton kulma pöllyttää lunta ylös.
        const { x, z, depth, speed } = vehicle.plough;
        const force = Math.min(depth / 0.7, 1) * Math.min(speed / 14, 1);
        ploughed += PLOUGH_RATE * force * dt;
        for (; ploughed >= 1; ploughed--) spawn(x + spread(0.4), vehicle.y + 0.2, z + spread(0.4), velocityOf(vehicle), 0.25 + 0.5 * force, 1.3 * force, style.verge ? 4 : 0);
      }
      tailLights.forEach(({ position, color }, i) => {
        uniforms.tailPosition.value[i].copy(position);
        uniforms.tailColor.value.copy(color).multiplyScalar(0.028);
      });

      const drag = Math.exp(-1.7 * dt);
      puffs = puffs.filter((puff) => (puff.age += dt) < puff.life);
      for (const puff of puffs) {
        puff.vx = WIND.x + (puff.vx - WIND.x) * drag;
        puff.vz = WIND.z + (puff.vz - WIND.z) * drag;
        puff.x += puff.vx * dt;
        puff.z += puff.vz * dt;
        puff.lift += puff.rise * dt;
        puff.angle += puff.spin * drag * dt;
        puff.distance = (puff.x - camera.position.x) ** 2 + (puff.z - camera.position.z) ** 2;
      }
      puffs.sort((a, b) => b.distance - a.distance); // kaukaisin ensin
      puffs.forEach((puff, i) => {
        const t = puff.age / puff.life;
        const size = puff.size + puff.growth * Math.sqrt(t);
        const alpha = OPACITY * puff.strength * Math.min(t / style.appear, 1) * (1 - t) ** style.fade;
        center.setXYZ(i, puff.x, puff.y + size * 0.3 + puff.lift, puff.z);
        ground.setX(i, puff.y);
        look.setXYZW(i, size, alpha, puff.angle, 0.15 + 0.75 * t);
        cloud.setX(i, puff.cloud);
      });
      geometry.instanceCount = puffs.length;
      center.needsUpdate = ground.needsUpdate = look.needsUpdate = cloud.needsUpdate = true;
    },
  };
}
