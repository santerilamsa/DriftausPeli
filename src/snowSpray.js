import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';
import { HEADLIGHT } from './headlights.js';
import { createSmokeTexture } from './smokeTexture.js';

const MOST = 460;
const WIND = { x: 0.7, z: -0.4 };
const WHITE = [1, 1, 1];
const OVERHEAD = { from: [0.3, 1, 0.2], color: 0xfff0d6 }; // mastojen valo, jos kentällä ei ole omaa kuuta

const vertexShader = /* glsl */ `
  attribute vec3 center;
  attribute vec4 look; // koko, peitto, kierto, hajoaminen
  attribute float cloud; // kuva 0…3, paakuilla -1
  attribute vec3 tint;
  uniform float haze;
  uniform vec3 ambientColor;
  uniform vec3 sunColor;
  uniform vec3 sunDirection;
  uniform vec3 tailPosition;
  uniform vec3 tailColor;
  varying vec2 vUv;
  varying vec2 vTurn;
  varying vec2 vCorner;
  varying float vAlpha;
  varying float vErosion;
  varying float vFog;
  varying float vClump;
  varying vec3 vBase;
  varying vec3 vSun;
  varying vec3 vSunView;
  varying vec3 vTint;
  ${FOG_AMOUNT}
  ${HEADLIGHT}
  void main() {
    vec4 view = viewMatrix * vec4(center, 1.0);
    vClump = cloud < 0.0 ? 1.0 : 0.0;
    vAlpha = look.y * mix(smoothstep(1.4, 4.0, -view.z), smoothstep(0.5, 1.2, -view.z), vClump);
    if (vAlpha < 0.006) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float c = cos(look.z), s = sin(look.z);
    view.xy += mat2(c, s, -s, c) * position.xy * look.x;
    vCorner = position.xy;
    vTint = tint;
    vTurn = vec2(c, s);
    vFog = fogAmount(-view.z * haze, center.y);
    vErosion = look.w;
    float picture = max(cloud, 0.0);
    vUv = (position.xy + 0.5 + vec2(mod(picture, 2.0), floor(picture * 0.5))) * 0.5;
    vec3 ray = normalize(center - cameraPosition);
    // Ohut lumipöly hehkuu, kun sen läpi katsotaan valoa kohti.
    float through = max(dot(ray, sunDirection), 0.0);
    vSun = sunColor * (0.55 + 1.5 * through * through * through * through);
    vSunView = (viewMatrix * vec4(sunDirection, 0.0)).xyz;
    vec3 away = tailPosition - center;
    vec2 beam = headBeam(center - headPlace);
    vBase = ambientColor + tailColor / (1.0 + 5.0 * dot(away, away)) + headColor * min(beam.x * 0.16, 2.6);
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 fogColor;
  varying vec2 vUv;
  varying vec2 vTurn;
  varying vec2 vCorner;
  varying float vAlpha;
  varying float vErosion;
  varying float vFog;
  varying float vClump;
  varying vec3 vBase;
  varying vec3 vSun;
  varying vec3 vSunView;
  varying vec3 vTint;
  void main() {
    float alpha;
    vec3 color;
    if (vClump > 0.5) {
      float rim = length(vCorner) * (1.0 + 0.12 * sin(atan(vCorner.y, vCorner.x) * 2.0 + vErosion * 40.0));
      alpha = vAlpha * smoothstep(0.5, 0.3, rim);
      color = vBase + vSun * (0.55 + 0.9 * dot(vCorner, vSunView.xy));
    } else {
      vec4 puff = texture2D(map, vUv);
      float density = puff.a * smoothstep(vErosion - 0.35, vErosion + 0.3, puff.b * 0.75 + puff.a * 0.45);
      alpha = density * vAlpha;
      vec2 tilt = puff.rg * 2.0 - 1.0;
      vec3 normal = vec3(mat2(vTurn.x, vTurn.y, -vTurn.y, vTurn.x) * tilt, sqrt(max(1.0 - dot(tilt, tilt), 0.0)));
      float lit = 0.5 + 0.5 * dot(normal, vSunView);
      color = vBase * (0.8 + 0.3 * normal.y) * (0.75 + 0.4 * puff.b) + vSun * (0.35 + 0.9 * lit * lit) * (1.15 - 0.35 * density);
    }
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(mix(color * vTint, fogColor, vFog), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Telasta ja suksista pöllyävä lumi: pehmeitä pilviä ja niiden seassa lentäviä paakkuja, yhtenä piirtokutsuna. Sama
 * tekijä käy muullekin irtoaineelle, kun spawn saa sävyn (dirtWake.js).
 */
export function createSnowSpray(headlights) {
  const quad = new THREE.CircleGeometry(0.52, 8);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position);
  const attribute = (name, size) => {
    const buffer = new THREE.InstancedBufferAttribute(new Float32Array(MOST * size), size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, buffer);
    return buffer;
  };
  const [center, look, cloud, tint] = [attribute('center', 3), attribute('look', 4), attribute('cloud', 1), attribute('tint', 3)];
  geometry.instanceCount = 0;
  const uniforms = {
    ...headlights,
    map: { value: createSmokeTexture() },
    fogColor: { value: new THREE.Color() },
    haze: { value: 1 },
    ambientColor: { value: new THREE.Color() },
    sunColor: { value: new THREE.Color() },
    sunDirection: { value: new THREE.Vector3(0, 1, 0) },
    tailPosition: { value: new THREE.Vector3() },
    tailColor: { value: new THREE.Color() },
  };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const sunlight = new THREE.Color();
  let flakes = [];
  let night = 1;

  return {
    object: mesh,
    setTheme({ fog, haze = 1, ambient, sun, moon = OVERHEAD, moonlight }) {
      uniforms.fogColor.value.set(fog);
      uniforms.haze.value = haze;
      night = sun ? 0.15 : 1; // päivällä takavalo ei värjää lunta
      uniforms.ambientColor.value.set(ambient.sky).multiplyScalar(ambient.intensity * (sun ? 0.85 : 0.62));
      const light = sun ?? moon;
      sunlight.set(light.color).multiplyScalar((sun?.light ?? moonlight) * (sun ? 0.3 : 0.19));
      uniforms.sunDirection.value.set(...light.from).normalize();
    },
    clear() {
      flakes = [];
      geometry.instanceCount = 0;
    },
    /** Uusi hiukkanen: paikka, nopeus { x, y, z }, voima 0…1. clump on lentävä paakku, muuten pehmeä pilvi. tone on sävy, ja size ja life kertovat oletuskoon ja -keston. */
    spawn(x, y, z, velocity, strength, clump = false, { tone = WHITE, size = 1, life = 1 } = {}) {
      if (flakes.length >= MOST) flakes.shift();
      const r = Math.random;
      flakes.push(clump
        ? { x, y, z, vx: velocity.x, vy: velocity.y, vz: velocity.z, age: 0, life: 0.45 + 0.5 * r(), size: 0.014 + 0.05 * r() ** 3, growth: 0, angle: 0, spin: 0, cloud: -1, strength: 0.85, floor: y - 0.3, distance: 0 }
        : { x, y, z, vx: velocity.x, vy: velocity.y, vz: velocity.z, age: 0, life: 0.7 + 1.1 * r() * (0.5 + strength), size: 0.26 + 0.26 * r(), growth: (1.2 + 1.9 * r()) * (0.5 + 0.8 * strength), angle: r() * 6.28, spin: (r() - 0.5) * 1.6, cloud: Math.floor(r() * 4), strength, floor: y - 0.3, distance: 0 });
      const flake = flakes.at(-1);
      flake.tone = tone;
      flake.size *= size;
      flake.growth *= size;
      flake.life *= life;
    },
    update(dt, camera, { shade = 0, tail = null } = {}) {
      uniforms.sunColor.value.copy(sunlight).multiplyScalar(1 - 0.8 * shade);
      if (tail) {
        uniforms.tailPosition.value.copy(tail.position);
        uniforms.tailColor.value.copy(tail.color).multiplyScalar(0.012 * night);
      }
      flakes = flakes.filter((flake) => (flake.age += dt) < flake.life);
      const drag = Math.exp(-3.1 * dt);
      for (const flake of flakes) {
        const solid = flake.cloud < 0;
        if (solid) flake.vy -= 9.8 * dt;
        else {
          flake.vx = WIND.x + (flake.vx - WIND.x) * drag;
          flake.vz = WIND.z + (flake.vz - WIND.z) * drag;
          flake.vy = -0.35 + (flake.vy + 0.35) * drag;
        }
        flake.x += flake.vx * dt;
        flake.y = Math.max(flake.y + flake.vy * dt, flake.floor);
        flake.z += flake.vz * dt;
        flake.angle += flake.spin * dt;
        flake.distance = (flake.x - camera.position.x) ** 2 + (flake.y - camera.position.y) ** 2 + (flake.z - camera.position.z) ** 2;
      }
      flakes.sort((a, b) => b.distance - a.distance);
      flakes.forEach((flake, i) => {
        const t = flake.age / flake.life;
        const solid = flake.cloud < 0;
        const size = flake.size + flake.growth * Math.sqrt(t);
        center.setXYZ(i, flake.x, flake.y + (solid ? 0 : size * 0.22), flake.z);
        look.setXYZW(i, size, solid ? flake.strength * Math.min((1 - t) * 4, 1) : 0.95 * flake.strength * Math.min(t / 0.06, 1) * (1 - t) ** 1.25, flake.angle, 0.1 + 0.8 * t);
        cloud.setX(i, flake.cloud);
        tint.setXYZ(i, ...flake.tone);
      });
      geometry.instanceCount = flakes.length;
      center.needsUpdate = look.needsUpdate = cloud.needsUpdate = tint.needsUpdate = true;
    },
  };
}
