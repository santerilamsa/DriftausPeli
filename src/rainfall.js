import * as THREE from 'three';
import { HEADLIGHT } from './headlights.js';

const BOX = 30; // pisarat kiertävät kameran ympärillä tämän kokoisessa kuutiossa (m)
const DROPS = 5200;

/** Vesisade, jonka liike lasketaan kokonaan näytönohjaimella. amount 0…1 on sateen voimakkuus. Ajovalot sytyttävät keilaan osuvat pisarat. */
export function createRainfall(amount) {
  const count = Math.round(DROPS * amount);
  const seeds = new Float32Array(count * 6);
  const ends = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const seed = [Math.random() * BOX, Math.random() * BOX, Math.random() * BOX];
    seeds.set([...seed, ...seed], i * 6);
    ends[i * 2 + 1] = 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  geometry.setAttribute('end', new THREE.BufferAttribute(ends, 1));
  const uniforms = { time: { value: 0 }, open: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      ${HEADLIGHT}
      attribute float end;
      uniform float time;
      uniform float open;
      varying float vLight;
      void main() {
        float speed = 8.5 + 2.0 * fract(position.x * 7.3);
        vec3 fall = vec3(0.9, -speed, 0.35);
        vec3 p = mod(position + fall * time - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
        float away = length(p);
        p += cameraPosition - fall * 0.05 * end;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        float near = smoothstep(1.2, 3.5, away) * smoothstep(${(BOX / 2).toFixed(1)}, 7.0, away);
        vLight = open * near * (0.3 + min(0.07 * headBeam(p - headPlace).x, 0.6)) * (1.0 - 0.8 * end);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vLight;
      void main() {
        gl_FragColor = vec4(0.72, 0.78, 0.86, vLight);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  material.userData.headlit = true;
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.renderOrder = 3;
  return {
    object: lines,
    /** sheltered: auto on katon alla, joten sade ei näy. */
    update(dt, sheltered = false) {
      uniforms.time.value = (uniforms.time.value + dt) % 3000;
      uniforms.open.value += ((sheltered ? 0 : 1) - uniforms.open.value) * (1 - Math.exp(-5 * dt));
    },
  };
}
