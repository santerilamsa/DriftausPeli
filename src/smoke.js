import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';
import { velocityOf, wheelPositions } from './vehicle.js';

const MAX_PUFFS = 140;
const PUFFS_PER_SECOND = 38; // yhtä luisuvaa rengasta kohti
const OPACITY = 0.6;

/** Pilvimäinen savukuvio monesta pehmeästä läiskästä. */
function createPuffTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  for (let i = 0; i < 46; i++) {
    const angle = i * 2.4;
    const reach = Math.sqrt(i / 46) * size * 0.3;
    const x = size / 2 + Math.cos(angle) * reach;
    const y = size / 2 + Math.sin(angle) * reach;
    const radius = size * (0.09 + 0.1 * Math.abs(Math.sin(i * 12.9)));
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, 'rgba(255,255,255,0.26)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

const vertexShader = /* glsl */ `
  attribute vec3 center;
  attribute vec4 look; // koko, alfa, kierto, kirkkaus
  varying vec2 vUv;
  varying float vAlpha;
  varying float vLight;
  varying float vDepth;
  varying float vHeight;
  void main() {
    vHeight = center.y;
    vec4 view = modelViewMatrix * vec4(center, 1.0);
    float c = cos(look.z), s = sin(look.z);
    view.xy += mat2(c, s, -s, c) * position.xy * look.x;
    vUv = uv;
    vLight = look.w;
    vDepth = -view.z;
    // Aivan kameran edessä oleva savu häivytetään, ettei se peitä näkymää.
    vAlpha = look.y * smoothstep(1.0, 3.5, vDepth);
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 fogColor;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vLight;
  varying float vDepth;
  varying float vHeight;
  ${FOG_AMOUNT}
  void main() {
    float alpha = texture2D(map, vUv).a * vAlpha;
    if (alpha < 0.004) discard;
    // Yläreuna saa enemmän valoa kuin alareuna.
    vec3 color = vec3(0.80, 0.86, 0.96) * vLight * (0.75 + 0.5 * vUv.y);
    gl_FragColor = vec4(mix(color, fogColor, fogAmount(vDepth, vHeight)), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Luisuvien takarenkaiden savu yhtenä piirtokutsuna.
 * brightnessAt(x, z) kertoo katuvalojen kirkkauden välillä 0–1.
 */
export function createSmoke(brightnessAt) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position);
  geometry.setAttribute('uv', quad.attributes.uv);
  const center = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const look = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('center', center);
  geometry.setAttribute('look', look);
  geometry.instanceCount = 0;

  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      map: { value: createPuffTexture() },
      fogColor: { value: new THREE.Color() },
    },
    transparent: true,
    depthWrite: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  let puffs = [];
  let pending = 0;
  const spread = (amount) => (Math.random() - 0.5) * 2 * amount;

  function spawn(x, z, velocity, strength) {
    if (puffs.length >= MAX_PUFFS) puffs.shift();
    puffs.push({
      x: x + spread(0.15),
      z: z + spread(0.15),
      vx: velocity.x * 0.35 + spread(0.7),
      vz: velocity.z * 0.35 + spread(0.7),
      rise: 0.35 + Math.random() * 0.5,
      lift: 0,
      age: 0,
      life: 1.1 + Math.random() * 1.1,
      size: 0.45 + Math.random() * 0.25,
      growth: 1.9 + Math.random() * 1.1,
      angle: Math.random() * Math.PI * 2,
      spin: spread(0.7),
      strength,
    });
  }

  return {
    object: mesh,
    setFog(color) {
      mesh.material.uniforms.fogColor.value.set(color);
    },
    clear() {
      puffs = [];
      geometry.instanceCount = 0;
    },
    update(vehicle, dt) {
      const slide = vehicle.rearSlide;
      if (slide > 0.15) {
        pending += PUFFS_PER_SECOND * slide * dt;
        const velocity = velocityOf(vehicle);
        const rear = wheelPositions(vehicle).filter((wheel) => !wheel.front);
        for (; pending >= 1; pending--) rear.forEach(({ x, z }) => spawn(x, z, velocity, slide));
      } else {
        pending = 0;
      }

      const drag = Math.exp(-1.8 * dt);
      puffs = puffs.filter((puff) => (puff.age += dt) < puff.life);
      puffs.forEach((puff, i) => {
        puff.vx *= drag;
        puff.vz *= drag;
        puff.x += puff.vx * dt;
        puff.z += puff.vz * dt;
        puff.lift += puff.rise * dt;
        puff.angle += puff.spin * dt;
        const t = puff.age / puff.life;
        const size = puff.size + puff.growth * Math.sqrt(t);
        const alpha = OPACITY * puff.strength * Math.min(t / 0.12, 1) * (1 - t) ** 1.4;
        center.setXYZ(i, puff.x, 0.1 + size * 0.33 + puff.lift, puff.z);
        look.setXYZW(i, size, alpha, puff.angle, 0.3 + 0.7 * brightnessAt(puff.x, puff.z));
      });
      geometry.instanceCount = puffs.length;
      center.needsUpdate = look.needsUpdate = true;
    },
  };
}
